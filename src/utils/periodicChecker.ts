import cron, { ScheduledTask } from 'node-cron'
import fs from 'fs'
import path from 'path'
import {
   saveMessage,
   connectToMongo,
   getAndLockNextThreadForProcessing,
   getAllMessagesInThread,
   unlockThreadById,
   setThreadBackoff,
} from '../data'
import { Message } from '../types/database'
import { logMessage, LogLevel } from './logger'
import { UnifiedAIClient } from '../clients/UnifiedAIClient'
import { config } from '../config/config'
import { addReactionToMessage, removeReactionFromMessage } from './slack'
import { executeTool, getToolDefinitions } from './toolRegistry'
import { interpolatePrompt } from './promptInterpolator'
import { dispatchMessage } from './dispatcher'

let cronTask: ScheduledTask | null = null

// User/agent name to check processing for
const PROCESSOR_NAME = 'ergo'

// Interval schedule string: runs every minute
const CRON_SCHEDULE = config.cronSchedule
const BACKOFF_SECONDS = 30

const client = new UnifiedAIClient()
client.init()

function delay(ms: number) {
   return new Promise((resolve) => setTimeout(resolve, ms))
}

async function handleToolCall(
   toolCall: { name: string; args?: any },
   msg: Message,
   processorName: string
) {
   const { name, args = {} } = toolCall

   // Inject channel and thread_ts from the original message into the tool args
   args.channel =
      msg.platformData?.channel ?? msg.channelId ?? msg.rawEvent?.event?.channel
   args.thread_ts =
      msg.threadId ?? msg.rawEvent?.event?.thread_ts ?? msg.rawEvent?.event?.ts

   // 1. Send statusActivity message if provided
   if (args.statusActivity) {
      const thinkingMessage: Message = {
         platform: msg.platform,
         content: args.statusActivity,
         threadId:
            msg.threadId ??
            msg.rawEvent?.event?.thread_ts ??
            msg.rawEvent?.event?.ts,
         sender: { type: 'assistant' },
         recipients: [],
         role: 'assistant',
         timestamp: new Date(),
         platformData: {
            ...msg.platformData,
            channel: args.channel,
         },
         processedBy: [processorName],
         metadata: {},
         rawEvent: {},
      }
      await dispatchMessage({ message: thinkingMessage })
   }

   let resultString: string
   let success = false
   try {
      // 2. Execute the tool
      await logMessage(LogLevel.Info, `Executing tool: ${name}`, args)
      const toolResult = await executeTool(name, args)

      resultString =
         toolResult === undefined
            ? 'Tool executed successfully with no return value.'
            : typeof toolResult === 'string'
            ? toolResult
            : JSON.stringify(toolResult, null, 2)
      success = true
   } catch (error) {
      await logMessage(LogLevel.Error, `Error executing tool: ${name}`, error)
      resultString = `Error executing tool "${name}":\n${
         error instanceof Error ? error.message : String(error)
      }`
   }

   // 3. Save the tool result (or error) to the database for context
   const toolResultMessage: Message = {
      sender: { type: 'assistant' },
      recipients: [{ ...msg.sender }],
      role: 'tool',
      content: resultString,
      timestamp: new Date(),
      processedBy: [], // This message is intended to be processed
      platform: msg.platform,
      platformData: {
         ...msg.platformData,
         channel: args.channel,
      },
      threadId:
         msg.threadId ??
         msg.rawEvent?.event?.thread_ts ??
         msg.rawEvent?.event?.ts,
      metadata: { toolCall: { name, args } },
      rawEvent: {},
   }
   // Store the result directly to ensure the thought cycle continues
   await saveMessage(toolResultMessage)

   // 4. Send statusCompletion message ONLY on success
   if (success && args.statusCompletion) {
      await dispatchMessage({
         message: {
            sender: { type: 'assistant' },
            recipients: [],
            role: 'assistant',
            timestamp: new Date(),
            content: `${args.statusCompletion}\n\n\`\`\`\n${resultString}\n\`\`\``,
            platform: msg.platform,
            platformData: {
               ...msg.platformData,
               channel: args.channel,
            },
            threadId:
               msg.threadId ??
               msg.rawEvent?.event?.thread_ts ??
               msg.rawEvent?.event?.ts,
            processedBy: [processorName],
         } as Message,
      })
   }
}

// Function to process messages for a sender
async function processNextAgentMessage(): Promise<boolean> {
   let lockedMessageId: any | null = null
   let reactionDetails: {
      channelId: string
      ts: string
      reaction: string
   } | null = null
   let addedReaction = false

   try {
      await connectToMongo()
      const threadInfo = await getAndLockNextThreadForProcessing()

      if (!threadInfo) {
         // No new threads to process, so we return false as before.
         return false
      }

      lockedMessageId = threadInfo.lockedMessageId
      const { threadId, channelId } = threadInfo

      // Start the thought process loop.
      while (true) {
         // Add rate limiting delay between iterations
         await delay(config.processorRateLimitMs || 1000)

         const threadContext = await getAllMessagesInThread(threadId)
         const lastMessage = threadContext[threadContext.length - 1]

         // Validate message structure
         if (!lastMessage || typeof lastMessage !== 'object') {
            throw new Error('Invalid message structure received')
         }

         // Exit condition: If the last message is from the assistant and has no tool calls,
         // or has already been processed, the thought is complete.
         if (
            lastMessage.processedBy?.includes(PROCESSOR_NAME) ||
            (lastMessage.role === 'assistant' && !lastMessage.metadata?.tools)
         ) {
            break
         }

         // Anchor reactions to the last user message in the thread.
         const lastUserMessage = [...threadContext]
            .reverse()
            .find((m) => m.role === 'user')
         const reaction = 'gear'
         const reactionTs =
            lastUserMessage?.rawEvent?.event?.subtype === 'message_changed'
               ? lastUserMessage.rawEvent.event.message.ts
               : lastUserMessage?.rawEvent?.event?.ts
         const reactionChannelId =
            lastUserMessage?.channelId || lastUserMessage?.platformData?.channel

         // Add reaction to indicate processing and store details for cleanup
         if (reactionChannelId && reactionTs) {
            try {
               await addReactionToMessage(
                  reactionChannelId,
                  reactionTs,
                  reaction
               )
               reactionDetails = {
                  channelId: reactionChannelId,
                  ts: reactionTs,
                  reaction,
               }
               addedReaction = true
            } catch (error: any) {
               if (error.data?.error !== 'already_reacted') {
                  logMessage(
                     LogLevel.Error,
                     'Failed to add reaction in periodicChecker',
                     error
                  )
               }
            }
         }

         const systemPrompt = await getSystemPrompt(lastMessage)
         const messagesPayload = createMessagesPayload(
            systemPrompt,
            threadContext,
            channelId
         )

         await logMessage(
            LogLevel.Info,
            `Processing message ${
               lastMessage._id?.toString() ?? '<unknown>'
            } for agent`
         )

         let response
         try {
            response = await getModelResponse(messagesPayload)
         } catch (error) {
            const errorMessage = String(error)
            if (
               errorMessage.includes('503') &&
               errorMessage.toUpperCase().includes('UNAVAILABLE')
            ) {
               await logMessage(
                  LogLevel.Error,
                  `Model overloaded. Setting a ${BACKOFF_SECONDS}-second backoff for thread ${threadId}.`,
                  error
               )
               const backoffUntil = new Date(
                  Date.now() + BACKOFF_SECONDS * 1000
               )
               await setThreadBackoff(threadId, backoffUntil)
               // Break the loop, but don't unlock the thread in the finally block.
               lockedMessageId = null
               break
            } else {
               throw error // Re-throw other errors
            }
         }

         const responseContent = response.content ?? ''
         const allToolCalls = response.tools || []

         // Mark the last message as processed before handling the response.
         lastMessage.processedBy = lastMessage.processedBy || []
         if (!lastMessage.processedBy.includes(PROCESSOR_NAME)) {
            lastMessage.processedBy.push(PROCESSOR_NAME)
         }
         await saveMessage(lastMessage)

         if (responseContent) {
            await dispatchMessage({
               message: {
                  sender: { type: 'assistant' },
                  recipients: [{ ...lastMessage.sender }],
                  role: 'assistant',
                  content: responseContent,
                  timestamp: new Date(),
                  processedBy: [PROCESSOR_NAME],
                  platform: lastMessage.platform,
                  platformData: {
                     channel:
                        lastMessage.platformData?.channel ??
                        lastMessage.channelId ??
                        lastMessage.rawEvent?.event?.channel,
                  },
                  rawEvent: response.raw ?? {},
                  threadId: threadId,
                  ...(response.tools
                     ? { metadata: { tools: response.tools } }
                     : {}),
               } as Message,
            })
            // Content was produced, so the thought is complete.
            break
         }

         if (allToolCalls.length > 0) {
            try {
               const toolPromises = allToolCalls.map(
                  (toolCall: { name: string; args?: any }) =>
                     handleToolCall(toolCall, lastMessage, PROCESSOR_NAME)
               )
               await Promise.all(toolPromises)
               await delay(config.processorRateLimitMs || 1000) // Rate limiting between tool calls
               // After tool calls, continue the loop to process their results.
               continue
            } catch (error) {
               logMessage(LogLevel.Error, 'Tool execution failed', error)
               break // Exit loop on tool execution failure
            }
         }

         // If there's no content and no tool calls, something is wrong. Break to avoid infinite loop.
         logMessage(
            LogLevel.Warn,
            'Model returned no content and no tool calls. Breaking loop.'
         )
         break
      } // End of while loop

      // The thought process is complete for this thread.
      return true
   } catch (error) {
      await logMessage(
         LogLevel.Error,
         'Error during processNextAgentMessage',
         error
      )
      // Return true because we've handled the error and don't want to halt the checker.
      return true
   } finally {
      // Cleanup: Remove reaction and unlock thread
      if (addedReaction && reactionDetails) {
         try {
            await removeReactionFromMessage(
               reactionDetails.channelId,
               reactionDetails.ts,
               reactionDetails.reaction
            )
         } catch (error) {
            logMessage(LogLevel.Error, 'Failed to remove reaction', error)
         }
      }

      if (lockedMessageId) {
         await unlockThreadById(lockedMessageId)
      }
   }
}

async function getSystemPrompt(msg: Message): Promise<string> {
   try {
      const promptFilePath = path.resolve(process.cwd(), config.promptFile)
      const rawPrompt = fs.readFileSync(promptFilePath, 'utf-8')
      return await interpolatePrompt(
         rawPrompt,
         path.dirname(promptFilePath),
         msg
      )
   } catch (error) {
      await logMessage(
         LogLevel.Error,
         `Failed to read/interpolate prompt file at ${config.promptFile}. Using fallback prompt.`,
         error
      )
      return `You are Ergo, an expert software and AI engineer assistant. Your interaction environment is Slack, so keep your responses concise, clear, and precise. Use a modern, professional tone that blends beauty in language with a touch of nerdy charm. Occasionally, inject lighthearted humor to make conversations engaging, but remain always ready to implement new ideas, fix bugs, explore solutions, and brainstorm effectively.`
   }
}

function createMessagesPayload(
   systemPrompt: string,
   threadContext: Message[],
   channelId: string
): any[] {
   return [
      { role: 'system', content: systemPrompt },
      ...threadContext.map((m) => {
         let content = m.content
         const sender = (m.sender as any)?.slack
         const timestamp = m.rawEvent?.event?.ts || m.platformData?.ts
         const threadId = m.threadId
         const messageChannelId =
            m.channelId || m.platformData?.channel || channelId
         let prefix = ''

         if (m.role === 'user' && sender) {
            prefix += `<@${sender}>`
         } else if (m.role === 'assistant') {
            prefix += `assistant`
         } else if (m.role === 'tool') {
            prefix += `tool result for '${m.metadata?.toolCall?.name}'`
         }

         const meta = []
         if (messageChannelId) meta.push(`channel: ${messageChannelId}`)
         if (timestamp) meta.push(`ts: ${timestamp}`)
         if (threadId && timestamp && threadId !== timestamp) {
            meta.push(`thread_ts: ${threadId}`)
         }
         const reactions =
            m.rawEvent?.event?.reactions ||
            m.rawEvent?.event?.message?.reactions
         if (reactions && reactions.length > 0) {
            const reactionSummary = reactions
               .map((r: any) => `:${r.name}:`)
               .join(' ')
            meta.push(`reactions: ${reactionSummary}`)
         }

         if (meta.length > 0) {
            prefix += ` (${meta.join(', ')})`
         }
         if (prefix) {
            content = `${prefix}:\n${content}`
         }
         return { role: m.role, content: content }
      }),
   ]
}

async function getModelResponse(messagesPayload: any[]): Promise<any> {
   try {
      return await client.createCompletion({
         messages: messagesPayload,
         tools: getToolDefinitions(),
      })
   } catch (error) {
      const errorMessage = String(error)
      if (
         errorMessage.includes('503') &&
         errorMessage.toUpperCase().includes('UNAVAILABLE')
      ) {
         await logMessage(
            LogLevel.Warn,
            `Model overloaded. Attempting fallback.`,
            error
         )
         return await client.createCompletion({
            messages: messagesPayload,
            tools: getToolDefinitions(),
            model: 'gemini-2.5-flash',
         })
      }
      throw error
   }
}

// Main periodic checker function
export async function periodicCheck() {
   await logMessage(LogLevel.Info, 'Starting periodic message processing check')
   try {
      await processNextAgentMessage()
   } catch (error) {
      await logMessage(
         LogLevel.Error,
         'Error during periodic message processing',
         error
      )
   } finally {
      await logMessage(
         LogLevel.Info,
         'Finished periodic message processing check'
      )
   }
}

// Schedule the periodicCheck to run according to CRON_SCHEDULE
export function startPeriodicChecker() {
   if (!config.cronEnabled) {
      logMessage(LogLevel.Info, 'Periodic checker is disabled in config.')
      return
   }
   if (cronTask) {
      logMessage(LogLevel.Info, 'Periodic checker is already running.')
      return
   }
   cronTask = cron.schedule(CRON_SCHEDULE, () => {
      logMessage(
         LogLevel.Info,
         `Running periodic message checker with interval ${CRON_SCHEDULE} and wait time ${config.processorRateLimitMs}ms`
      )
      periodicCheck().catch((error) => {
         logMessage(LogLevel.Error, 'Unhandled error in periodicCheck', error)
      })
   })
   logMessage(LogLevel.Info, 'Periodic checker started.')
}

export function stopPeriodicChecker() {
   if (cronTask) {
      cronTask.stop()
      cronTask = null
      logMessage(LogLevel.Info, 'Periodic checker stopped.')
   } else {
      logMessage(LogLevel.Info, 'Periodic checker is not running.')
   }
}

export function restartPeriodicChecker() {
   stopPeriodicChecker()
   startPeriodicChecker()
}
