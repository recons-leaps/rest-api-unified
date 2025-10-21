import dotenv from 'dotenv'
dotenv.config()

import express, { Application, Request, Response, NextFunction } from 'express'
import https from 'https'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { config } from './config/config'
import authRouter from './routes/auth'
import shareRouter from './routes/share'
import configureRouter from './routes/configure'
import { proxyMiddleware } from './middleware/proxy'
import { loggingMiddleware } from './middleware/logging'
import { logMessage, LogLevel, logIntroduction } from './utils/logger'
import { prepopulateDatabase } from './data/prepopulate'
import { connectToMongo, closeMongoConnection } from './data'
import mongoose from 'mongoose'
import {
   startPeriodicChecker,
   stopPeriodicChecker,
} from './utils/periodicChecker'
import { proxyActivatorService } from './services/proxyActivator'
import { sendToSlack } from './utils/slack'
import bodyParser from 'body-parser'
import slackMessagesRouter from './routes/messages/slack'
import verifySlackSignature from './middleware/slackAuth'
import {
   initializePreDbScripts,
   initializePostDbScripts,
   waitForPersistentScripts,
} from './utils/scriptManager'
import { loadTools } from './utils/toolRegistry'
import { deploymentManager } from './services/deploymentManager'

export const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf-8'))

const app: Application = express()

app.use(
   bodyParser.json({
      verify: (req, res, buf) => {
         ;(req as any).rawBody = buf
      },
      limit: '50mb',
   })
)
app.use(bodyParser.urlencoded({ extended: true }))
app.use(express.static('public'))
app.use(loggingMiddleware)
app.use(proxyMiddleware)

// Root endpoint returning the API version and status
app.get('/', (req: Request, res: Response) => {
   try {
      res.status(200).json({ status: 'OK', version: pkg.version })
   } catch (error) {
      logMessage(LogLevel.Error, 'Failed to read package.json', error)
      res.status(500).json({ error: 'Could not retrieve API version' })
   }
})

// Mount messages router at /messages/slack
app.use('/messages/slack', verifySlackSignature, slackMessagesRouter)

// Mount auth router at /auth
app.use('/auth', authRouter)

// Mount share router at /share
app.use('/share', shareRouter)

// Mount configure router at /configure
app.use('/configure', configureRouter)

// Error handling for routes
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
   logMessage(LogLevel.Error, `Unhandled error: ${err.message}`, err.stack)
   res.status(500).send('Internal Server Error')
})

// Start HTTP and HTTPS servers
export const startServer = async () => {
   try {
      //
      await logIntroduction({ dispatch: true })

      // Initialize pre-DB scripts first
      await initializePreDbScripts()

      // Wait for persistent scripts to be ready
      await waitForPersistentScripts()

      // Connect to MongoDB and log status
      const db = await connectToMongo()
      logMessage(
         LogLevel.Info,
         'Connected to MongoDB database:',
         db.databaseName
      )
      logMessage(LogLevel.Info, `MongoDB connection string: ${config.mongoUri}`)

      // Connect Mongoose
      await mongoose.connect(config.mongoUri)
      logMessage(LogLevel.Info, 'Mongoose connected')

      // Prepopulate DB with users
      await prepopulateDatabase()

      // Initialize deployment manager in the background
      deploymentManager.initialize().catch((error) => {
         logMessage(
            LogLevel.Error,
            'Error initializing deployment manager in background:',
            error
         )
      })

      // Load SSL certificates
      const keyPath = path.resolve(config.sslKeyPath)
      const certPath = path.resolve(config.sslCertPath)

      const httpsOptions = {
         key: fs.readFileSync(keyPath),
         cert: fs.readFileSync(certPath),
      }

      // Create HTTP server
      const httpServer = http.createServer(app)

      // Add error handling for HTTP server
      httpServer.on('error', (e: NodeJS.ErrnoException) => {
         if (e.code === 'EADDRINUSE') {
            logMessage(
               LogLevel.Warn,
               `HTTP port ${config.httpPort} is already in use.`
            )
         } else {
            throw e
         }
      })

      // Start HTTP server
      httpServer.listen(config.httpPort, () => {
         logMessage(
            LogLevel.Info,
            `HTTP server running on port ${config.httpPort}`
         )
      })

      // Create HTTPS server
      const httpsServer = https.createServer(httpsOptions, app)

      // Add error handling for HTTPS server
      httpsServer.on('error', (e: NodeJS.ErrnoException) => {
         if (e.code === 'EADDRINUSE') {
            logMessage(
               LogLevel.Warn,
               `HTTPS port ${config.httpsPort} is already in use.`
            )
         } else {
            throw e
         }
      })

      // Start HTTPS server
      httpsServer.listen(config.httpsPort, () => {
         logMessage(
            LogLevel.Info,
            `HTTPS server running on port ${config.httpsPort}`
         )
         proxyActivatorService.activate()
      })

      // Start periodicChecker after startup
      logMessage(LogLevel.Info, 'Starting periodic message checker')

      // Initialize scripts and load tools
      await initializePostDbScripts()
      await loadTools()

      startPeriodicChecker()
   } catch (error) {
      logMessage(LogLevel.Error, `Failed to start servers: ${error}`)
      // Rethrow so callers (like ensureServerRunning) can handle the failure
      throw error
   }
}

// Helper to probe the local HTTP health endpoint
export const checkServer = async (timeoutMs = 2000): Promise<boolean> => {
   return new Promise((resolve) => {
      const req = http.request(
         {
            hostname: 'localhost',
            port: config.httpPort,
            path: '/', // Check root endpoint for health
            method: 'GET',
            timeout: timeoutMs,
         },
         (res) => {
            res.on('data', () => {})
            res.on('end', () => {
               resolve(res.statusCode === 200)
            })
         }
      )

      req.on('error', () => resolve(false))
      req.on('timeout', () => {
         req.destroy()
         resolve(false)
      })
      req.end()
   })
}

// Ensure the REST API is running; if not, attempt to start it.
export const ensureServerRunning = async (): Promise<boolean> => {
   logMessage(
      LogLevel.Info,
      `Confirming ${pkg?.name} Express API has been initialized...`
   )
   const alive = await checkServer()
   if (alive) return true

   // Not running - start server and poll until ready
   try {
      await startServer()
   } catch (err) {
      logMessage(
         LogLevel.Error,
         'Failed to start server from ensureServerRunning',
         err
      )
      return false
   }

   // Poll for readiness (max 15s)
   const deadline = Date.now() + 15000
   while (Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      if (await checkServer(2000)) return true
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 1000))
   }

   return false
}

const gracefulShutdown = async () => {
   logMessage(LogLevel.Info, 'Shutting down gracefully...')
   // Deactivate proxy first
   await proxyActivatorService.deactivate().catch((error) => {
      logMessage(
         LogLevel.Error,
         'Error deactivating proxy during shutdown',
         error
      )
   })

   stopPeriodicChecker()
   await closeMongoConnection()

   logMessage(LogLevel.Info, 'Periodic checker stopped.')
   logMessage(LogLevel.Info, 'MongoDB connection closed.')
   process.exit(0)
}

// Listen for shutdown signals
process.on('SIGTERM', gracefulShutdown)
process.on('SIGINT', gracefulShutdown)

ensureServerRunning()
