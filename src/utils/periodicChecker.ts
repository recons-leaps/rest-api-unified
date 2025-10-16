import cron, { ScheduledTask } from 'node-cron'
import fs from 'fs'
import path from 'path'
import {
   saveMessage,
   connectToMongo,
   getLastMessagesBySender,
   getAndMarkNextUnprocessedAgentMessage,
} from '../data'
import { Message } from '../types/database'
import { logMessage, LogLevel } from './logger'
import { UnifiedAIClient } from '../clients/UnifiedAIClient'
import { config } from '../config/config'
import {
   addReactionToMessage,
   removeReactionFromMessage,
   sendToSlack,
} from './slack'
import { executeTool, getToolDefinitions } from './toolRegistry'
import { interpolatePrompt } from './promptInterpolator'

let isProcessing = false // Lock to prevent overlapping runs
let cronTask: ScheduledTask | null = null

export const isPeriodicCheckerProcessing = () => isProcessing

// User/agent name to check processing for
const PROCESSOR_NAME = 'ergo'

// Interval schedule string: runs every minute
const CRON_SCHEDULE = config.cronSchedule

const client = new UnifiedAIClient()
client.init()

function delay(ms: number) {
   return new Promise((resolve) => setTimeout(resolve, ms))
}

async function handleToolCall(
   toolCall: { name: string; args: any },
   msg: Message,
   processorName: string
) {
   const { name, args } = toolCall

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
            channel: msg.channelId ?? msg.rawEvent?.event?.channel,
         },
         processedBy: ['system'],
         metadata: {},
         rawEvent: {},
      }
      await sendToSlack(thinkingMessage)
      await saveMessage(thinkingMessage)
   }

   let resultString: string

   try {
      // 2. Execute the tool
      logMessage(LogLevel.Info, `Executing tool: ${name}`, args)
      const toolResult = await executeTool(name, args)

      resultString =
         toolResult === undefined
            ? 'Tool executed successfully with no return value.'
            : typeof toolResult === 'string'
            ? toolResult
            : JSON.stringify(toolResult, null, 2)
   } catch (error) {
      logMessage(LogLevel.Error, `Error executing tool: ${name}`, error)
      resultString = `Error executing tool "${name}":\n${
         error instanceof Error ? error.message : String(error)
      }`
   }

   // 3. Save the tool result (or error) to the database
   const toolResultMessage: Message = {
      sender: { type: 'assistant' },
      recipients: [{ ...msg.sender }],
      role: 'tool',
      content: resultString,
      timestamp: new Date(),
      processedBy: [processorName],
      platform: msg.platform,
      platformData: {
         ...msg.platformData,
         channel: msg.channelId ?? msg.rawEvent?.event?.channel,
      },
      threadId:
         msg.threadId ??
         msg.rawEvent?.event?.thread_ts ??
         msg.rawEvent?.event?.ts,
      metadata: { toolCall: { name, args } },
      rawEvent: {},
   }
   await saveMessage(toolResultMessage)

   // 4. Send statusCompletion message if provided
   if (args.statusCompletion) {
      await sendToSlack({
         sender: { type: 'assistant' },
         recipients: [],
         role: 'assistant',
         timestamp: new Date(),
         content: `${args.statusCompletion}\n\n\`\`\`\n${resultString}\n\`\`\``,
         platform: msg.platform,
         platformData: {
            ...msg.platformData,
            channel: msg.channelId ?? msg.rawEvent?.event?.channel,
         },
         threadId:
            msg.threadId ??
            msg.rawEvent?.event?.thread_ts ??
            msg.rawEvent?.event?.ts,
      } as Message)
   }
}

// Function to process messages for a sender
async function processNextAgentMessage() {
   logMessage(LogLevel.Info, `Starting processing next agent message`)

   // Ensure a database connection is established before processing
   try {
      await connectToMongo()
   } catch (error) {
      logMessage(
         LogLevel.Error,
         'Failed to connect to MongoDB in periodic checker. Aborting this cycle.',
         error
      )
      return // Exit if we can't connect to the database
   }

   let systemPrompt: string | undefined

   // eslint-disable-next-line no-constant-condition
   while (true) {
      const msg = await getAndMarkNextUnprocessedAgentMessage(
         null, // No specific sender, look for any message addressed to the agent
         PROCESSOR_NAME,
         config.slack.bot.user_id,
         config.slack.team_id
      )

      if (!msg) {
         logMessage(LogLevel.Info, `No new messages to process for agent`)
         break // Exit the loop if no message is found
      }

      // If we have a message, ensure the prompt is generated (only once per run)
      if (!systemPrompt) {
         try {
            const promptFilePath = path.resolve(
               process.cwd(),
               config.promptFile
            )
            const rawPrompt = fs.readFileSync(promptFilePath, 'utf-8')
            systemPrompt = await interpolatePrompt(rawPrompt, msg)
            logMessage(
               LogLevel.Info,
               `Successfully loaded and interpolated system prompt for this run.`
            )
         } catch (error) {
            logMessage(
               LogLevel.Error,
               `Failed to read/interpolate prompt file at ${config.promptFile}. Using fallback prompt.`,
               error
            )
            systemPrompt = `You are Ergo, an expert software and AI engineer assistant. Your interaction environment is Slack, so keep your responses concise, clear, and precise. Use a modern, professional tone that blends beauty in language with a touch of nerdy charm. Occasionally, inject lighthearted humor to make conversations engaging, but remain always ready to implement new ideas, fix bugs, explore solutions, and brainstorm effectively.`
         }
      }

      const reaction = 'eyes'
      const channelId = msg.channelId ?? msg.rawEvent?.event?.channel
      const timestamp = msg.rawEvent?.event?.ts

      try {
         if (channelId && timestamp) {
            await addReactionToMessage(channelId, timestamp, reaction)
         }

         logMessage(
            LogLevel.Debug,
            `Fetching last 100 messages for message ${
               msg._id?.toString() ?? '<unknown>'
            }`
         )
         // Fetch last 100 messages including processed for context
         const last100Messages = await getLastMessagesBySender(
            msg.sender.type === 'user' && msg.sender.slack
               ? msg.sender.slack.userId
               : '',
            100,
            msg.threadId
         )

         // Create a payload for the model: system prompt + context plus oldest unprocessed message
         const messagesPayload = [
            { role: 'system', content: systemPrompt },
            ...last100Messages.map((m) => {
               let content = m.content
               // For user messages, prepend sender, timestamp, and threadId for context.
               if (m.role === 'user') {
                  const sender = (m.sender as any)?.slack
                  const timestamp = m.rawEvent?.event?.ts
                  const threadId = m.threadId

                  let prefix = ''
                  if (sender) {
                     prefix += `<@${sender}>`
                  }

                  const meta = []
                  if (timestamp) meta.push(`ts: ${timestamp}`)
                  if (threadId) meta.push(`thread_ts: ${threadId}`)

                  if (meta.length > 0) {
                     prefix += ` (${meta.join(', ')})`
                  }

                  if (prefix) {
                     content = `${prefix}: ${content}`
                  }
               }
               return {
                  role: m.role,
                  content: content,
               }
            }),
            {
               role: msg.role,
               content: (() => {
                  if (msg.role === 'user') {
                     const sender = (msg.sender as any)?.slack
                     const timestamp = msg.rawEvent?.event?.ts
                     const threadId = msg.threadId

                     let prefix = ''
                     if (sender) {
                        prefix += `<@${sender}>`
                     }

                     const meta = []
                     if (timestamp) meta.push(`ts: ${timestamp}`)
                     if (threadId) meta.push(`thread_ts: ${threadId}`)

                     if (meta.length > 0) {
                        prefix += ` (${meta.join(', ')})`
                     }

                     if (prefix) {
                        return `${prefix}: ${msg.content}`
                     }
                  }
                  return msg.content
               })(),
            },
         ]

         logMessage(
            LogLevel.Info,
            `Processing message ${msg._id?.toString() ?? '<unknown>'} for agent`
         )

         let response
         let usedFallback = false

         try {
            // Call the completion API with the default model
            response = await client.createCompletion({
               messages: messagesPayload,
               tools: getToolDefinitions(),
            })
         } catch (error) {
            logMessage(
               LogLevel.Error,
               `Initial completion API call failed for message ${
                  msg._id?.toString() ?? '<unknown>'
               }`,
               error
            )

            // Check if the error is due to model overload (HTTP 503 UNAVAILABLE)
            const errorMessage = String(error)
            const isModelOverloaded =
               errorMessage.includes(
                  'GoogleGenAIClient: generateContent failed'
               ) &&
               errorMessage.includes('"code":503') &&
               errorMessage.includes('"status":"UNAVAILABLE"')

            if (isModelOverloaded) {
               logMessage(
                  LogLevel.Warn,
                  `Model overloaded error detected. Attempting fallback to 'gemini-2.5-flash' for message ${
                     msg._id?.toString() ?? '<unknown>'
                  }`
               )
               try {
                  // Retry with the fallback model
                  response = await client.createCompletion({
                     messages: messagesPayload,
                     tools: getToolDefinitions(),
                     model: 'gemini-2.5-flash', // Specify fallback model
                  })
                  usedFallback = true
                  logMessage(
                     LogLevel.Info,
                     `Successfully used fallback model 'gemini-2.5-flash' for message ${
                        msg._id?.toString() ?? '<unknown>'
                     }`
                  )
               } catch (fallbackError) {
                  logMessage(
                     LogLevel.Error,
                     `Fallback to 'gemini-2.5-flash' also failed for message ${
                        msg._id?.toString() ?? '<unknown>'
                     }`,
                     fallbackError
                  )
                  throw fallbackError // Re-throw if fallback also fails
               }
            } else {
               throw error // Re-throw if it's a different error
            }
         }

         let responseContent = response.content ?? ''
         const toolCallsFromContent: { name: string; args: any }[] = []

         // Check for <tool_code> in the response content
         if (response.content) {
            const toolCodeRegex = /<tool_code>([\s\S]*?)<\/tool_code>/g
            const matches = [...response.content.matchAll(toolCodeRegex)]

            for (const match of matches) {
               const toolCodeJson = match[1]
               try {
                  const parsedToolCall = JSON.parse(toolCodeJson)
                  let toolName: string | undefined
                  let toolArgs: any | undefined

                  if (parsedToolCall.tool_name && parsedToolCall.props) {
                     // Handles { "tool_name": "...", "props": { ... } }
                     toolName = parsedToolCall.tool_name
                     toolArgs = parsedToolCall.props
                  } else if (parsedToolCall.tool) {
                     // Handles { "tool": "...", "arg1": "...", "arg2": "..." }
                     toolName = parsedToolCall.tool
                     const { tool, ...args } = parsedToolCall
                     toolArgs = args
                  }

                  if (toolName && toolArgs) {
                     toolCallsFromContent.push({
                        name: toolName,
                        args: toolArgs,
                     })
                     // Remove the tool code from the content that will be posted
                     responseContent = responseContent
                        .replace(match[0], '')
                        .trim()
                  } else {
                     logMessage(
                        LogLevel.Warn,
                        'Could not parse tool from <tool_code> due to unknown format',
                        parsedToolCall
                     )
                  }
               } catch (error) {
                  logMessage(
                     LogLevel.Error,
                     'Failed to parse tool from <tool_code>',
                     error
                  )
               }
            }
         }

         // Combine tool calls from both sources
         const allToolCalls = [
            ...(response.tools || []).map((t) => ({
               name: t.name,
               args: t.args,
            })),
            ...toolCallsFromContent,
         ]

         // If there is remaining content, post it as a message
         if (responseContent) {
            // If no tool is called, proceed with the regular response
            logMessage(
               LogLevel.Debug,
               `Received completion response for message ${
                  msg._id?.toString() ?? '<unknown>'
               }: ${responseContent ?? '<no content>'}`
            )

            // On success, mark message as processed by this processor
            msg.processedBy = msg.processedBy || []
            if (!msg.processedBy.includes(PROCESSOR_NAME)) {
               msg.processedBy.push(PROCESSOR_NAME)
            }
            delete msg.isProcessing // Remove the processing flag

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
               content: responseContent ?? '',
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
               `Sent bot reply message to Slack for message ${
                  msg._id?.toString() ?? '<unknown>'
               }`
            )
         }

         // Execute all found tool calls
         if (allToolCalls.length > 0) {
            for (const toolCall of allToolCalls) {
               await handleToolCall(toolCall, msg, PROCESSOR_NAME)
            }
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

         // Ensure the processing flag is removed even if an error occurs
         delete msg.isProcessing
         await saveMessage(msg)
      } finally {
         if (channelId && timestamp) {
            await removeReactionFromMessage(channelId, timestamp, reaction)
         }
      }
   }
}

// Main periodic checker function
async function periodicCheck() {
   if (isProcessing) {
      logMessage(
         LogLevel.Info,
         'Periodic check already in progress, skipping this interval'
      )
      return
   }
   isProcessing = true
   logMessage(LogLevel.Info, 'Starting periodic message processing check')

   try {
      await processNextAgentMessage()
   } catch (error) {
      logMessage(
         LogLevel.Error,
         'Error during periodic message processing',
         error
      )
   } finally {
      logMessage(LogLevel.Info, 'Finished periodic message processing check')
      isProcessing = false
   }
}

// Schedule the periodicCheck to run according to CRON_SCHEDULE
export function startPeriodicChecker() {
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
