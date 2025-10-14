import express, { Application, Request, Response } from 'express'
import https from 'https'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { config } from './config/config'
import { exec } from 'child_process'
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
} from './utils/periodicChecker'
import { proxyActivatorService } from './services/proxyActivator'
import { sendToSlack } from './utils/slack'
import { Message } from './types/database'

const app: Application = express()

app.use(express.json())
app.use(express.static('public'))
app.use(loggingMiddleware)

// Basic route for health check
app.get('/health', (req: Request, res: Response) => {
   res.status(200).json({ status: 'OK' })
})

// Root endpoint returning the API version
app.get('/', (req: Request, res: Response) => {
   try {
      const packageJsonPath = path.resolve(__dirname, '..', 'package.json')
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
      res.status(200).json({ version: packageJson.version })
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

// Define interface for startup scripts
interface StartupScript {
   name: string
   command: string
   enabled?: boolean
}

// Execute startup scripts defined in config
const executeStartupScripts = () => {
   logMessage(LogLevel.Info, 'Executing startup scripts...')
   config.startupScripts.forEach((script: StartupScript) => {
      if (script.enabled) {
         logMessage(LogLevel.Info, `Executing startup script: ${script.name}`)
         const child = exec(script.command, (error, stdout, stderr) => {
            if (error) {
               logMessage(
                  LogLevel.Error,
                  `Error in script ${script.name}, continuing: ${error.message}`
               )
               // Do NOT terminate process on error
               return
            }
            if (stdout)
               logMessage(
                  LogLevel.Debug,
                  `Output from script ${script.name}: ${stdout}`
               )
            if (stderr)
               logMessage(
                  LogLevel.Warn,
                  `Error output from script ${script.name}: ${stderr}`
               )
         })

         child.on('exit', (code) => {
            logMessage(
               LogLevel.Info,
               `Script ${script.name} exited with code ${code}`
            )
         })
      } else {
         logMessage(
            LogLevel.Info,
            `Skipping startup script: ${script.name} (disabled)`
         )
      }
   })
}

// Start HTTP and HTTPS servers
const startServer = async () => {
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
         content: 'Test message: Slack sending functionality is operational',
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
      process.exit(1)
   }
}

startServer()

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

   // You can add other cleanup tasks here, like closing the MongoDB connection
   process.exit(0)
}

// Listen for shutdown signals
process.on('SIGTERM', gracefulShutdown)
process.on('SIGINT', gracefulShutdown)
