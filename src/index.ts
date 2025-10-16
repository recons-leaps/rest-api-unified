import express, { Application, Request, Response } from 'express'
import https from 'https'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { config } from './config/config'
import messagesRouter from './routes/messages'
import authRouter from './routes/auth'
import shareRouter from './routes/share'
import configureRouter from './routes/configure'
import { proxyMiddleware } from './middleware/proxy'
import { loggingMiddleware } from './middleware/logging'
import { logMessage, LogLevel } from './utils/logger'
import { prepopulateDatabase } from './data/prepopulate'
import { connectToMongo } from './data'
import {
   startPeriodicChecker,
   isPeriodicCheckerProcessing,
   stopPeriodicChecker,
} from './utils/periodicChecker'
import { proxyActivatorService } from './services/proxyActivator'
import { sendToSlack } from './utils/slack'
import { Message } from './types/database'
import { executeStartupScripts } from './utils/scriptExecutor'
import { closeMongoConnection } from './data'

const pkg = require('../package.json')

const app: Application = express()

app.use(express.json({ limit: '50mb' }))
app.use(express.static('public'))
app.use(loggingMiddleware)

// Basic route for health check
app.get('/health', (req: Request, res: Response) => {
   res.status(200).json({ status: 'OK' })
})
// Root endpoint returning the API version
app.get('/', (req: Request, res: Response) => {
   try {
      res.status(200).json({ version: pkg.version })
   } catch (error) {
      logMessage(LogLevel.Error, 'Failed to read package.json', error)
      res.status(500).json({ error: 'Could not retrieve API version' })
   }
})

// Mount messages router at /messages
app.use('/messages', proxyMiddleware, messagesRouter)

// Mount auth router at /auth
app.use('/auth', authRouter)

// Mount share router at /
app.use('/', shareRouter)

// Mount configure router at /configure
app.use('/configure', configureRouter)

// Start HTTP and HTTPS servers
export const startServer = async () => {
   try {
      // Execute startup scripts first to establish necessary tunnels
      executeStartupScripts()

      // Load SSL certificates
      const keyPath = path.resolve(config.sslKeyPath)
      const certPath = path.resolve(config.sslCertPath)

      const httpsOptions = {
         key: fs.readFileSync(keyPath),
         cert: fs.readFileSync(certPath),
      }

      // Connect to MongoDB and log status
      const db = await connectToMongo()
      logMessage(
         LogLevel.Info,
         'Connected to MongoDB database:',
         db.databaseName
      )
      logMessage(LogLevel.Info, `MongoDB connection string: ${config.mongoUri}`)

      // Prepopulate DB with users
      await prepopulateDatabase()

      // Send a test message to Slack on startup
      const testMessage: Message = {
         sender: { type: 'assistant' },
         recipients: [],
         role: 'assistant',
         content: `Ergo agent infrastructure version ${
            pkg?.version
         } deployed on (${require('os').hostname()}).`,
         timestamp: new Date(),
         platform: 'slack',
         processedBy: ['system'],
         metadata: {},
         platformData: { channelId: config.slack.channels.general },
         rawEvent: {},
      }

      await sendToSlack(testMessage)
      logMessage(LogLevel.Info, 'Sent test Slack message on startup')

      // Start HTTP server
      http.createServer(app).listen(config.httpPort, () => {
         logMessage(
            LogLevel.Info,
            `HTTP server running on port ${config.httpPort}`
         )
      })

      // Start HTTPS server
      https.createServer(httpsOptions, app).listen(config.httpsPort, () => {
         logMessage(
            LogLevel.Info,
            `HTTPS server running on port ${config.httpsPort}`
         )
         proxyActivatorService.activate()
      })

      // Start periodicChecker after startup
      logMessage(LogLevel.Info, 'Starting periodic message checker')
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
            path: '/health',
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

// If this file is run directly, start the server. When required by tests, callers
// should use `ensureServerRunning()` to control startup.
if (require.main === module) {
   startServer()
}

const gracefulShutdown = async () => {
   logMessage(LogLevel.Info, 'Starting graceful shutdown...')
   await proxyActivatorService.deactivate()

   // Wait for the periodic checker to finish processing
   if (isPeriodicCheckerProcessing()) {
      logMessage(LogLevel.Info, 'Waiting for periodic checker to finish...')
      // You might want to add a timeout here to prevent waiting indefinitely
      while (isPeriodicCheckerProcessing()) {
         await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      logMessage(LogLevel.Info, 'Periodic checker finished.')
   }

   stopPeriodicChecker()
   await closeMongoConnection()

   // You can add other cleanup tasks here, like closing the MongoDB connection
   process.exit(0)
}

// Listen for shutdown signals
process.on('SIGTERM', gracefulShutdown)
process.on('SIGINT', gracefulShutdown)
