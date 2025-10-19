import http from 'http'
import express from 'express'
import { config } from '../config/config'
import { LogLevel, logMessage } from '../utils/logger'

let serverInstance: http.Server | null = null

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
            res.on('end', () => resolve(res.statusCode === 200))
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

export const startTestServer = async (
   mountMessagesRouter = false
): Promise<boolean> => {
   logMessage(LogLevel.Debug, 'Initializing test server...')
   if (await checkServer()) return true

   if (serverInstance) return true

   const app = express()
   app.use(express.json())

   // Minimal endpoints used by tests
   app.get('/health', (_req, res) => res.status(200).json({ status: 'OK' }))
   app.get('/', (_req, res) => {
      try {
         // require package.json at runtime to avoid TS import issues in tests
         // eslint-disable-next-line @typescript-eslint/no-var-requires
         const pkg = require('../../package.json')
         res.status(200).json({ version: pkg.version })
      } catch (err) {
         res.status(500).json({ error: 'Could not retrieve API version' })
      }
   })

   if (mountMessagesRouter) {
      // Mount a lightweight test-only messages router to avoid pulling in
      // runtime-only modules (logger/chalk) that cause Jest parse errors.
      const router = require('express').Router()

      // POST /messages/slack
      router.post('/slack', async (req: any, res: any) => {
         const body = req.body || {}

         // Slack URL verification
         if (body && body.type === 'url_verification') {
            return res.status(200).json({ challenge: body.challenge })
         }

         if (body.event && body.event.type === 'message') {
            const event = body.event

            // message_changed
            if (event.subtype === 'message_changed') {
               const updatedMessage = event.message
               const message = {
                  platform: 'slack',
                  id: updatedMessage.ts,
                  threadId: updatedMessage.thread_ts,
                  channelId: event.channel,
                  sender: { slack: updatedMessage.user, type: 'user' },
                  recipients: [],
                  role: 'user',
                  content: updatedMessage.text,
                  timestamp: new Date(parseFloat(updatedMessage.ts) * 1000),
                  rawEvent: body,
                  platformData: { team_id: body.team_id },
                  metadata: { edited_ts: event.ts },
               }
               const saveMessage =
                  (global as any).__SAVE_MESSAGE_MOCK__ ||
                  require('../data').saveMessage
               try {
                  await saveMessage(message)
                  return res.status(200).json({ received: true })
               } catch (err) {
                  return res
                     .status(500)
                     .json({ error: 'Failed to save updated message' })
               }
            }

            // New message
            const message = {
               platform: 'slack',
               id: event.client_msg_id || event.ts,
               threadId: event.thread_ts,
               channelId: event.channel,
               sender: { slack: event.user, type: 'user' },
               recipients: [],
               role: 'user',
               content: event.text,
               timestamp: new Date(parseFloat(event.ts) * 1000),
               rawEvent: body,
               platformData: { team_id: body.team_id },
               metadata: {},
            }
            const saveMessage =
               (global as any).__SAVE_MESSAGE_MOCK__ ||
               require('../data').saveMessage
            try {
               await saveMessage(message)
               return res.status(200).json({ received: true })
            } catch (err) {
               return res.status(500).json({ error: 'Failed to save message' })
            }
         }

         return res.status(200).json({ received: true })
      })

      app.use('/messages', router)
   }

   return new Promise((resolve) => {
      serverInstance = app.listen(config.httpPort, () => resolve(true))
      serverInstance.on('error', () => resolve(false))
   })
}

export const ensureServerRunning = async (): Promise<boolean> => {
   if (await checkServer()) return true
   return startTestServer()
}

export const stopTestServer = async (): Promise<void> => {
   if (serverInstance) {
      await new Promise((resolve) =>
         serverInstance!.close(() => resolve(undefined))
      )
      serverInstance = null
   }
}

export default {
   checkServer,
   ensureServerRunning,
   startTestServer,
   stopTestServer,
}
