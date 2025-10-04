import cron from 'node-cron'
import fs from 'fs'
import path from 'path'
import {
   getUnprocessedMessagesBySender,
   getLastMessagesBySender,
   saveMessage,
} from '../data'
import { Message } from '../types/database'
import { logMessage, LogLevel } from './logger'
import { UnifiedAIClient } from '../clients/UnifiedAIClient'
import { config } from '../config/config'
import { sendToSlack } from './slack'
import { executeTool, getToolDefinitions } from './toolRegistry'

let isProcessing = false // Lock to prevent overlapping runs

// User/agent name to check processing for
const PROCESSOR_NAME = 'ergo'

// Interval schedule string: runs every minute
const CRON_SCHEDULE = config.cronSchedule

let ERGO_SYSTEM_PROMPT: string

try {
   const promptFilePath = path.resolve(process.cwd(), config.promptFile)
   ERGO_SYSTEM_PROMPT = fs.readFileSync(promptFilePath, 'utf-8')
   logMessage(
      LogLevel.Info,
      `Successfully loaded system prompt from ${config.promptFile}`
   )
} catch (error) {
   logMessage(
      LogLevel.Error,
      `Failed to read prompt file at ${config.promptFile}. Using fallback prompt.`,
      error
   )
   ERGO_SYSTEM_PROMPT = `You are Ergo, an expert software and AI engineer assistant. Your interaction environment is Slack, so keep your responses concise, clear, and precise. Use a modern, professional tone that blends beauty in language with a touch of nerdy charm. Occasionally, inject lighthearted humor to make conversations engaging, but remain always ready to implement new ideas, fix bugs, explore solutions, and brainstorm effectively.`
}

const client = new UnifiedAIClient()
client.init()

function delay(ms: number) {
   return new Promise((resolve) => setTimeout(resolve, ms))
}

// Function to process messages for a sender
async function processMessagesForSender(senderUserId: string) {
   logMessage(
      LogLevel.Info,
      `Starting processing messages for sender ${senderUserId}`
   )
   // Get unprocessed messages
   const unprocessedMessages = await getUnprocessedMessagesBySender(
      senderUserId,
      PROCESSOR_NAME
   )

   if (unprocessedMessages.length === 0) {
      logMessage(
         LogLevel.Info,
         `No new messages to process for sender ${senderUserId}`
      )
      return
   } else {
      logMessage(
         LogLevel.Info,
         `${unprocessedMessages.length} unprocessed messages found for sender ${senderUserId}`
      )
   }

   for (const msg of unprocessedMessages) {
      try {
         logMessage(
            LogLevel.Debug,
            `Fetching last 100 messages for sender ${senderUserId}`
         )
         // Fetch last 100 messages including processed for context
         const last100Messages = await getLastMessagesBySender(
            senderUserId,
            100,
            msg.threadId
         )

         // Create a payload for the model: system prompt + context plus oldest unprocessed message
         const messagesPayload = [
            { role: 'system', content: ERGO_SYSTEM_PROMPT },
            ...last100Messages.map((m) => ({
               role: m.role,
               content: m.content,
            })),
            { role: msg.role, content: msg.content },
         ]

         logMessage(
            LogLevel.Info,
            `Processing message ${msg.id} from sender ${senderUserId}`
         )

         // Call the completion API
         const response = await client.createCompletion({
            messages: messagesPayload,
            tools: getToolDefinitions(),
         })

         // Check for tool calls in the response
         if (response.tools && response.tools.length > 0) {
            for (const toolCall of response.tools) {
               const { name, args } = toolCall

               // 1. Send statusActivity message if provided
               if (args.statusActivity) {
                  await sendToSlack({
                     content: args.statusActivity,
                     platform: msg.platform,
                     platformData: msg.platformData,
                     threadId: msg.threadId ?? msg.rawEvent?.event?.ts,
                  } as Message)
               }

               // 2. Execute the tool
               logMessage(LogLevel.Info, `Executing tool: ${name}`, args)
               const toolResult = await executeTool(name, args)

               // 3. Save the tool result to the database
               const toolResultMessage: Message = {
                  sender: { type: 'assistant' },
                  recipients: [{ ...msg.sender }],
                  role: 'tool',
                  content:
                     typeof toolResult === 'string'
                        ? toolResult
                        : JSON.stringify(toolResult, null, 2),
                  timestamp: new Date(),
                  processedBy: [PROCESSOR_NAME],
                  platform: msg.platform,
                  platformData: msg.platformData,
                  threadId: msg.threadId ?? msg.rawEvent?.event?.ts,
                  metadata: { toolCall: { name, args } },
               }
               await saveMessage(toolResultMessage)

               // 4. Send statusCompletion message if provided
               if (args.statusCompletion) {
                  const resultString =
                     typeof toolResult === 'string'
                        ? toolResult
                        : JSON.stringify(toolResult, null, 2)
                  await sendToSlack({
                     content: `${args.statusCompletion}\n\`\`\`\n${resultString}\n\`\`\``,
                     platform: msg.platform,
                     platformData: msg.platformData,
                     threadId: msg.threadId ?? msg.rawEvent?.event?.ts,
                  } as Message)
               }
            }
         }
         if (response.content) {
            // If no tool is called, proceed with the regular response
            logMessage(
               LogLevel.Debug,
               `Received completion response for message ${msg.id}: ${
                  response.content ?? response.text ?? '<no content>'
               }`
            )

            // On success, mark message as processed by this processor
            msg.processedBy = msg.processedBy || []
            if (!msg.processedBy.includes(PROCESSOR_NAME)) {
               msg.processedBy.push(PROCESSOR_NAME)
            }

            await saveMessage(msg)

            logMessage(
               LogLevel.Debug,
               `Saved processed state for message ${msg.id}`
            )

            // Save bot reply message
            // To create a thread from a top-level message, we use the message's own timestamp ('ts')
            const threadTimestamp = msg.threadId ?? msg.rawEvent?.event?.ts

            const botReplyMessage: Message = {
               sender: {
                  type: 'assistant',
               },
               recipients: [{ ...msg.sender }],
               role: 'assistant',
               content: response.content ?? response.text ?? '',
               timestamp: new Date(),
               processedBy: [PROCESSOR_NAME],
               metadata: {},
               platform: msg.platform, // Add platform property from original message
               platformData: {
                  channel:
                     msg.platformData?.channel ??
                     msg.channelId ??
                     msg.rawEvent?.event?.channel,
               },
               rawEvent: response.raw ?? {},
               threadId: threadTimestamp, // Use the original message's timestamp to start or continue a thread
               ...(response.tools
                  ? { metadata: { tools: response.tools } }
                  : {}),
            }

            // Remove _id if present to prevent duplicate key error
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            delete (botReplyMessage as any)._id

            await saveMessage(botReplyMessage)

            logMessage(
               LogLevel.Info,
               `Saved bot reply message for original message ${msg.id}`
            )

            await sendToSlack(botReplyMessage)

            logMessage(
               LogLevel.Info,
               `Sent bot reply message to Slack for message ${msg.id}`
            )
         }

         // Wait for rate limit delay before processing the next message
         await delay(config.processorRateLimitMs)

         logMessage(
            LogLevel.Info,
            `Waiting for ${config.processorRateLimitMs}ms before processing the next message`
         )
      } catch (error) {
         logMessage(
            LogLevel.Error,
            'Error processing message',
            (msg as any)?._id?.toString() ?? '<unknown>',
            error instanceof Error ? error.message : error
         )
         // Continue processing the next message
      }
   }
}

// Main periodic checker function
async function periodicCheck() {
   if (isProcessing) {
      logMessage(
         LogLevel.Info,
         'Skipping periodic check as a previous run is still in progress.'
      )
      return
   }

   isProcessing = true
   logMessage(LogLevel.Info, 'Starting periodic message processing check')
   try {
      // For demonstration, hardcode list of senders
      const sendersToCheck = ['U088DSKB9NJ']

      for (const senderId of sendersToCheck) {
         await processMessagesForSender(senderId)
      }
   } catch (error) {
      logMessage(
         LogLevel.Error,
         'Error during periodic message processing',
         error
      )
   } finally {
      logMessage(LogLevel.Info, 'Finished periodic message processing check')
      isProcessing = false // Release the lock
   }
}

// Schedule the periodicCheck to run according to CRON_SCHEDULE
export function startPeriodicChecker() {
   cron.schedule(CRON_SCHEDULE, () => {
      logMessage(
         LogLevel.Info,
         `Running periodic message checker with interval ${CRON_SCHEDULE} and wait time ${config.processorRateLimitMs}ms`
      )
      periodicCheck().catch((error) => {
         logMessage(LogLevel.Error, 'Unhandled error in periodicCheck', error)
      })
   })
}
