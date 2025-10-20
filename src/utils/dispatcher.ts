import { Message, saveMessage } from '../data'
import { sendToSlack, sendBlockKitMessage } from './slack'
import { logMessage, LogLevel } from './logger'
import { ChatPostMessageResponse } from '@slack/web-api'
import { PreDispatchHandler } from '../types/dispatcher'

const messageCache = new Map<string, number>()
const DEFAULT_CACHE_EXPIRATION_MS = 60 * 60 * 1000 // 1 hour

const preDispatchHandlers: PreDispatchHandler[] = []

export function registerPreDispatchHandler(handler: PreDispatchHandler) {
   preDispatchHandlers.push(handler)
}

export interface DispatchMessageOptions {
   message: Message
   threadContext?: Message[]
   transmit?: boolean
   store?: boolean
   cacheOptions?: {
      cache?: boolean
      expirationMs?: number
   }
}

export async function dispatchMessage({
   message,
   threadContext,
   transmit = true,
   store = true,
   cacheOptions,
}: DispatchMessageOptions): Promise<void> {
   let processedMessage = { ...message }
   for (const handler of preDispatchHandlers) {
      processedMessage = await handler(processedMessage, threadContext)
   }

   // Check cache if enabled
   if (cacheOptions?.cache) {
      const now = Date.now()
      const lastSent = messageCache.get(processedMessage.content)
      const expiration =
         cacheOptions.expirationMs ?? DEFAULT_CACHE_EXPIRATION_MS

      if (lastSent && now - lastSent < expiration) {
         await logMessage(
            LogLevel.Info,
            'Skipping duplicate message within cache expiration period.'
         )
         return
      }
      messageCache.set(processedMessage.content, now)
   }

   let messageId: any | null = null

   // 1. Store the message if requested
   if (store) {
      try {
         const messageToSave = { ...processedMessage }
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
         const channel =
            processedMessage.platformData?.channel ?? processedMessage.channelId
         if (!channel) {
            throw new Error('Cannot dispatch message without a channel.')
         }

         if (processedMessage.platformData?.blocks) {
            slackResponse = await sendBlockKitMessage(
               channel,
               processedMessage.platformData.blocks,
               processedMessage.content, // fallback text
               processedMessage.threadId
            )
         } else {
            slackResponse = await sendToSlack(processedMessage)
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
            ...processedMessage,
            _id: messageId,
            id: slackResponse.ts, // Slack's message ID (ts)
            threadId:
               slackResponse.message?.thread_ts ?? processedMessage.threadId,
            platformData: {
               ...processedMessage.platformData,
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
