import {
   WebClient,
   ChatPostMessageResponse,
   SearchMessagesResponse,
} from '@slack/web-api'
import { config } from '../config/config'
import { Message } from '../data'
import { logMessage, LogLevel } from './logger'
import util from 'util'

const slackToken = process.env.SLACK_BOT_TOKEN || ''
export const slackClient = new WebClient(slackToken)

export async function searchMessages(
   query: string
): Promise<SearchMessagesResponse> {
   try {
      const response = await slackClient.search.messages({
         query,
         sort: 'timestamp',
         sort_dir: 'desc',
      })
      return response
   } catch (error) {
      logMessage(LogLevel.Error, 'Error searching Slack messages', error)
      throw error
   }
}

// Helper to validate Slack timestamp format
function isValidSlackTs(ts: unknown): boolean {
   if (typeof ts !== 'string') return false
   // Slack ts is typically a float string with format "1234567890.123456"
   return /^\d{10}\.\d{6}$/.test(ts)
}

export async function sendToSlack(
   message: Message
): Promise<ChatPostMessageResponse | null> {
   try {
      // Fallback to config.slack.channels.general for default channel
      const channel =
         message.platformData?.channel ?? config.slack.channels.general
      if (!channel) {
         logMessage(LogLevel.Error, 'Slack channel not configured')
         return null
      }

      // Validate threadId for thread_ts usage
      const thread_ts = isValidSlackTs(message.threadId)
         ? message.threadId
         : undefined // Use message.threadId for threading

      const res = await slackClient.chat.postMessage({
         channel: channel,
         text: message.content,
         blocks: message?.blocks,
         thread_ts, // Only set if valid
      })

      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error: ${res.error ?? 'unknown error'}`
         )
         return null
      }

      logMessage(LogLevel.Info, `Sent message to Slack channel ${channel}`)
      return res
   } catch (error) {
      logMessage(LogLevel.Exception, 'Error sending message to Slack', error)
      return null
   }
}

export async function sendBlockKitMessage(
   channel: string,
   blocks: any[],
   fallbackText: string,
   thread_ts?: string
): Promise<ChatPostMessageResponse | null> {
   try {
      if (!channel) {
         logMessage(LogLevel.Error, 'Slack channel not configured')
         return null
      }

      const res = await slackClient.chat.postMessage({
         channel,
         blocks,
         text: fallbackText,
         thread_ts,
      })

      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error: ${res.error ?? 'unknown error'}`
         )
         return null
      }

      logMessage(
         LogLevel.Info,
         `Sent Block Kit message to Slack channel ${channel}`
      )
      return res
   } catch (error) {
      logMessage(
         LogLevel.Error,
         'Error sending Block Kit message to Slack',
         error
      )
      return null
   }
}

export async function getSlackChannelInfo(
   channelId: string
): Promise<{ name: string; topic: string; description: string } | null> {
   try {
      const result = await slackClient.conversations.info({
         channel: channelId,
      })

      if (result.ok && result.channel) {
         return {
            name: result.channel.name || '',
            topic: result.channel.topic?.value || '',
            description: result.channel.purpose?.value || '',
         }
      } else {
         logMessage(
            LogLevel.Error,
            `Could not get channel info: ${result.error}`
         )
         return null
      }
   } catch (error) {
      logMessage(
         LogLevel.Error,
         `Error fetching channel info from Slack for channel ${channelId}`,
         error
      )
      return null
   }
}

export async function getSlackChannels(): Promise<
   { id: string; name: string }[] | null
> {
   try {
      const result = await slackClient.conversations.list({
         types: 'public_channel',
         limit: 100,
      })

      if (result.ok && result.channels) {
         return result.channels
            .map((c) => ({
               id: c.id || '',
               name: c.name || '',
            }))
            .filter((c) => c.id && c.name)
      } else {
         logMessage(
            LogLevel.Error,
            `Could not get channel list: ${result.error}`
         )
         return null
      }
   } catch (error) {
      logMessage(
         LogLevel.Error,
         `Error fetching channel list from Slack`,
         error
      )
      return null
   }
}

export async function getSlackChannelMembers(
   channelId: string
): Promise<string[] | null> {
   try {
      const result = await slackClient.conversations.members({
         channel: channelId,
      })

      if (result.ok && result.members) {
         return result.members
      } else {
         logMessage(
            LogLevel.Error,
            `Could not get channel members: ${result.error}`
         )
         return null
      }
   } catch (error) {
      logMessage(
         LogLevel.Error,
         `Error fetching channel members from Slack for channel ${channelId}`,
         error
      )
      return null
   }
}

export async function setSlackChannelDetails(
   channelId: string,
   topic?: string,
   description?: string
): Promise<string> {
   const results = []
   if (topic) {
      try {
         const topicResult = await slackClient.conversations.setTopic({
            channel: channelId,
            topic: topic,
         })
         if (topicResult.ok) {
            results.push('Topic updated successfully.')
         } else {
            results.push(`Failed to update topic: ${topicResult.error}`)
         }
      } catch (error: any) {
         results.push(`Error updating topic: ${error.message}`)
      }
   }

   if (description) {
      try {
         const purposeResult = await slackClient.conversations.setPurpose({
            channel: channelId,
            purpose: description,
         })
         if (purposeResult.ok) {
            results.push('Description updated successfully.')
         } else {
            results.push(`Failed to update description: ${purposeResult.error}`)
         }
      } catch (error: any) {
         results.push(`Error updating description: ${error.message}`)
      }
   }

   if (results.length === 0) {
      return 'No updates were requested.'
   }

   return results.join(' ')
}

export async function addReactionToMessage(
   channelId: string,
   timestamp: string,
   reaction: string
): Promise<void> {
   try {
      const res = await slackClient.reactions.add({
         channel: channelId,
         timestamp: timestamp,
         name: reaction,
      })
      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error adding reaction: ${res.error ?? 'unknown error'}`
         )
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error adding reaction to message', error)
   }
}

export async function updateMessage(
   channelId: string,
   ts: string,
   text: string
): Promise<void> {
   try {
      const res = await slackClient.chat.update({
         channel: channelId,
         ts: ts,
         text: text,
      })
      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error updating message: ${res.error ?? 'unknown error'}`
         )
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error updating message', error)
   }
}

export async function deleteMessage(
   channelId: string,
   ts: string
): Promise<void> {
   try {
      const res = await slackClient.chat.delete({
         channel: channelId,
         ts: ts,
      })
      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error deleting message: ${res.error ?? 'unknown error'}`
         )
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error deleting message', error)
   }
}

export async function removeReactionFromMessage(
   channelId: string,
   timestamp: string,
   reaction: string
): Promise<void> {
   try {
      const res = await slackClient.reactions.remove({
         channel: channelId,
         timestamp: timestamp,
         name: reaction,
      })
      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error removing reaction: ${res.error ?? 'unknown error'}`
         )
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error removing reaction from message', error)
   }
}

export async function getSlackUsersInfo(
   userIds: string[]
): Promise<{ id: string; name: string; real_name: string }[] | null> {
   try {
      const users = await Promise.all(
         userIds.map(async (userId) => {
            const result = await slackClient.users.info({ user: userId })
            if (result.ok && result.user) {
               return {
                  id: result.user.id || '',
                  name: result.user.name || '',
                  real_name: result.user.real_name || '',
               }
            }
            return null
         })
      )
      return users.filter(
         (user): user is { id: string; name: string; real_name: string } =>
            user !== null
      )
   } catch (error) {
      logMessage(
         LogLevel.Error,
         `Error fetching user info from Slack for user IDs`,
         error
      )
      return null
   }
}
export function sendErrorToSlack(args: any[]) {
   const errorMessage = args
      .map((arg) => {
         if (typeof arg === 'object') {
            return util.inspect(arg, { colors: false, depth: 10 })
         }
         return arg.toString()
      })
      .join(' ')

   const blocks = [
      {
         type: 'header',
         text: {
            type: 'plain_text',
            text: ':rotating_light: An Error Occurred',
            emoji: true,
         },
      },
      {
         type: 'context',
         elements: [
            {
               type: 'mrkdwn',
               text: `*Timestamp:* ${new Date().toISOString()}`,
            },
         ],
      },
      {
         type: 'section',
         text: {
            type: 'mrkdwn',
            text: `\`\`\`\n${errorMessage}\n\`\`\``,
         },
      },
      {
         type: 'section',
         text: {
            type: 'mrkdwn',
            text: `<@${config.slack.tj_user_id}>, awaiting your authorization to begin the resolution process. Standing by...`,
         },
      },
   ]

   sendBlockKitMessage(
      config.slack.channels.errors,
      blocks,
      `Error: ${errorMessage}`
   )
}
