import { Router, Request, Response } from 'express'
import { LogLevel, logMessage } from '../../utils/logger'
import { saveMessage } from '../../data'
import { Platform, User, UserType, Message } from '../../types/database'

const router = Router()

router.get('/', (req: Request, res: Response) => {
   res.status(200).json({ success: true })
})

router.post('/', async (req: Request, res: Response) => {
   // Slack URL verification
   if (req.body && req.body.type === 'url_verification') {
      logMessage(LogLevel.Info, 'Received Slack URL verification request')
      return res.status(200).json({ challenge: req.body.challenge })
   }

   // Slack message event handling
   if (req.body.event && req.body.event.type === 'message') {
      const event = req.body.event
      logMessage(LogLevel.Info, 'Received Slack message event:', event)

      // Map incoming Slack message event to Message type
      const message: Message = {
         platform: 'slack',
         messageId: event.client_msg_id || event.ts,
         threadId: event.thread_ts,
         channelId: event.channel,
         sender: {
            slackUserId: event.user,
            type: 'user',
         },
         recipients: [],
         role: 'user',
         content: event.text,
         timestamp: new Date(parseFloat(event.ts) * 1000),
         rawEvent: req.body,
         platformData: {
            team_id: req.body.team_id,
         },
         metadata: {},
      }

      try {
         await saveMessage(message)
         logMessage(LogLevel.Info, 'Message saved to DB')
      } catch (error) {
         logMessage(LogLevel.Error, 'Error saving message:', error)
         return res.status(500).json({ error: 'Failed to save message' })
      }

      return res.status(200).json({ received: true })
   }

   // Generic Slack event handling
   logMessage(LogLevel.Info, 'Received Slack event or message', req.body)
   return res.status(200).json({ received: true })
})

export default router
