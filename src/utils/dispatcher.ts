import { Message, saveMessage } from '../data'
import { sendToSlack, sendBlockKitMessage } from './slack'
import { logMessage, LogLevel } from './logger'
import { ChatPostMessageResponse } from '@slack/web-api'

const messageCache = new Map<string, number>()
const DEFAULT_CACHE_EXPIRATION_MS = 60 * 60 * 1000 // 1 hour

export interface DispatchMessageOptions {
   message: Message
   transmit?: boolean
   store?: boolean
   cacheOptions?: {
      cache?: boolean
      expirationMs?: number
   }
}

export async function dispatchMessage({
   message,
   transmit = true,
   store = true,
   cacheOptions,
}: DispatchMessageOptions): Promise<void> {
   // Check cache if enabled
   if (cacheOptions?.cache) {
      const now = Date.now()
      const lastSent = messageCache.get(message.content)
      const expiration =
         cacheOptions.expirationMs ?? DEFAULT_CACHE_EXPIRATION_MS

      if (lastSent && now - lastSent < expiration) {
         await logMessage(
            LogLevel.Info,
            'Skipping duplicate message within cache expiration period.'
         )
         return
      }
      messageCache.set(message.content, now)
   }

   let messageId: any | null = null

   // 1. Store the message if requested
   if (store) {
      try {
         const messageToSave = { ...message }
         if (messageToSave._id) {
            delete messageToSave._id
         }
         messageId = await saveMessage(messageToSave)
      } catch (error) {
         await logMessage(
            LogLevel.Exception,
            'Failed to store message in dispatchMessage',
            error
         )
         return // Exit if storage fails
      }
   }

   // 2. Transmit the message if requested
   let slackResponse: ChatPostMessageResponse | null = null
   if (transmit) {
      try {
         const channel = message.platformData?.channel ?? message.channelId
         if (!channel) {
            throw new Error('Cannot dispatch message without a channel.')
         }

         if (message.platformData?.blocks) {
            slackResponse = await sendBlockKitMessage(
               channel,
               message.platformData.blocks,
               message.content, // fallback text
               message.threadId
            )
         } else {
            slackResponse = await sendToSlack(message)
         }
      } catch (error) {
         await logMessage(
            LogLevel.Exception,
            'Failed to transmit message in dispatchMessage',
            error
         )
      }
   }

   // 3. Update the stored message with Slack's response if it was stored and transmitted
   if (store && messageId && slackResponse?.ok && slackResponse?.ts) {
      try {
         const updatedMessageData = {
            ...message,
            _id: messageId,
            id: slackResponse.ts, // Slack's message ID (ts)
            threadId: slackResponse.message?.thread_ts ?? message.threadId,
            platformData: {
               ...message.platformData,
               ts: slackResponse.ts,
               thread_ts: slackResponse.message?.thread_ts,
            },
         }
         await saveMessage(updatedMessageData)
      } catch (error) {
         await logMessage(
            LogLevel.Exception,
            'Failed to update message with Slack response in dispatchMessage',
            error
         )
      }
   }
}
