import { Router, Request, Response } from 'express'
import os from 'os'
import { LogLevel, logMessage } from '../../utils/logger'
import {
   findAndUpdateMessageByTs,
   saveMessage,
   unlockMessageByTs,
} from '../../data'
import { User, Message } from '../../types/database'
import { proxyActivatorService } from '../../services/proxyActivator'
import { config } from '../../config/config'
import { dispatchMessage } from '../../utils/dispatcher'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const packageJson = require('../../../package.json')

const router = Router()

router.get('/health', (req: Request, res: Response) => {
   try {
      res.status(200).json({
         version: packageJson.version,
         hostname: os.hostname(),
      })
   } catch (error) {
      logMessage(LogLevel.Error, 'Failed to read package.json', error)
      res.status(500).json({ error: 'Could not retrieve API version' })
   }
})

async function handleMessageChanged(event: any, body: any, res: Response) {
   logMessage(LogLevel.Info, 'Received Slack message_changed event:', event)
   const { message } = event

   // TODO: This should be done instead when the payload is constructed and sent to the model
   const instructionalContent = `THE FOLLOWING MESSAGE (ts: ${message.ts}) HAS BEEN UPDATED BY THE USER:
----
${message.text}
----
THE TRANSCRIPT YOU RECEIVE REMAINS THE SAME ASIDE FROM THIS MESSAGE. PLEASE REVIEW YOUR RESPONSES IN THE THREAD AND USE YOUR TOOLS TO UPDATE OR DELETE ANY OF YOUR MESSAGES TO ENSURE THAT YOUR RESPONSES ARE STILL APPLICABLE.`

   try {
      const updatedMessage = await findAndUpdateMessageByTs(
         message.ts,
         instructionalContent,
         body
      )

      if (updatedMessage) {
         logMessage(
            LogLevel.Info,
            'Successfully found and updated message in DB with instructional prompt:',
            JSON.stringify(updatedMessage, null, 2)
         )

         // If a reply was edited, we must also unlock the parent message
         // to ensure the thread can be reprocessed.
         const isReply = message.thread_ts && message.thread_ts !== message.ts
         if (isReply) {
            await unlockMessageByTs(message.thread_ts)
            logMessage(
               LogLevel.Info,
               `Unlocked parent message with ts: ${message.thread_ts}`
            )
         }

         return res.status(200).json({ received: true })
      } else {
         logMessage(
            LogLevel.Warn,
            'Message with original timestamp not found for update.'
         )
         return res.status(404).json({ error: 'Original message not found' })
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error updating message:', error)
      return res.status(500).json({ error: 'Failed to update message' })
   }
}

router.post('/', async (req: Request, res: Response) => {
   logMessage(
      LogLevel.Info,
      'Received POST request on /messages/slack',
      JSON.stringify(req.body, null, 2)
   )
   if (proxyActivatorService.isProxyActive()) {
      logMessage(
         LogLevel.Info,
         'Proxy is active. Skipping message processing on this server.'
      )
      // A local development environment is handling this request.
      // Respond immediately to prevent duplicate processing.
      return res.status(200).send()
   }
   // Handle Slack Interactivity Payloads (e.g., button clicks)
   if (req.body.payload) {
      try {
         const payload = JSON.parse(req.body.payload)

         if (payload.type === 'block_actions' && payload.actions.length > 0) {
            const action = payload.actions[0]
            const user = payload.user
            const channel = payload.channel
            const threadTs =
               payload.container?.thread_ts || payload.container?.message_ts

            const message: Message = {
               platform: 'slack',
               id: payload.actions[0].action_ts, // Use action timestamp for a unique ID
               threadId: threadTs,
               channelId: channel.id,
               sender: {
                  slack: user.id,
                  type: 'user',
               },
               recipients: [],
               role: 'user',
               content: action.value, // The command text is in the action's value
               timestamp: new Date(
                  parseFloat(payload.actions[0].action_ts) * 1000
               ),
               rawEvent: payload,
               platformData: {
                  team_id: payload.team.id,
               },
               metadata: {},
            }

            logMessage(
               LogLevel.Info,
               'Dispatching new message from block_action to be stored:',
               JSON.stringify(message, null, 2)
            )
            await dispatchMessage({ message, store: true, transmit: false })
            logMessage(
               LogLevel.Info,
               'Block action message dispatched for storage.'
            )

            // Acknowledge the action immediately
            return res.status(200).send()
         }
      } catch (error) {
         logMessage(
            LogLevel.Error,
            'Error processing Slack interactive payload:',
            error
         )
         return res
            .status(500)
            .json({ error: 'Failed to process interactive payload' })
      }
   }

   // Slack URL verification
   if (req.body && req.body.type === 'url_verification') {
      logMessage(LogLevel.Info, 'Received Slack URL verification request')
      return res.status(200).json({ challenge: req.body.challenge })
   }

   // Slack message event handling
   if (
      req.body.event &&
      (req.body.event.type === 'message' ||
         req.body.event.type === 'app_mention')
   ) {
      const event = req.body.event

      // FIX: Ignore messages from the bot itself to prevent feedback loops
      if (event.user === config.slack.bot.user_id) {
         logMessage(
            LogLevel.Info,
            'Ignoring message from self (bot) to prevent feedback loop.'
         )
         return res.status(200).json({ received: true })
      }

      if (event.subtype === 'message_changed') {
         return handleMessageChanged(event, req.body, res)
      }

      logMessage(LogLevel.Info, 'Received Slack message event:', event)

      // Map incoming Slack message event to Message type
      const message: Message = {
         platform: 'slack',
         id: event.client_msg_id || event.ts,
         threadId: event.thread_ts || event.ts,
         channelId: event.channel,
         sender: {
            slack: event.user,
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
         logMessage(
            LogLevel.Info,
            'Saving new message to DB:',
            JSON.stringify(message, null, 2)
         )
         await saveMessage(message)
         logMessage(LogLevel.Info, 'Message saved to DB')
      } catch (error) {
         logMessage(LogLevel.Error, 'Error saving message:', error)
         return res.status(500).json({ error: 'Failed to save message' })
      }

      logMessage(LogLevel.Info, 'Successfully processed message event.')
      return res.status(200).json({ received: true })
   }

   // Generic Slack event handling
   logMessage(
      LogLevel.Warn,
      'Received unhandled Slack event type or request format:',
      req.body
   )
   return res.status(200).json({ received: true })
})

export default router
