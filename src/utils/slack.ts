import { WebClient } from '@slack/web-api'
import { config } from '../config/config'
import { Message } from '../types/database'
import { logMessage, LogLevel } from './logger'

const slackToken = process.env.SLACK_BOT_TOKEN || ''
const slackClient = new WebClient(slackToken)

// Helper to validate Slack timestamp format
function isValidSlackTs(ts: unknown): boolean {
   if (typeof ts !== 'string') return false
   // Slack ts is typically a float string with format "1234567890.123456"
   return /^\d{10}\.\d{6}$/.test(ts)
}

export async function sendToSlack(message: Message): Promise<void> {
   try {
      // Fallback to config.slack.channels.general for default channel
      const channel =
         message.platformData?.channel ?? config.slack.channels.general
      if (!channel) {
         logMessage(LogLevel.Error, 'Slack channel not configured')
         return
      }

      // Validate threadId for thread_ts usage
      const thread_ts = isValidSlackTs(message.threadId)
         ? message.threadId
         : undefined // Use message.threadId for threading

      const res = await slackClient.chat.postMessage({
         channel: channel,
         text: message.content,
         thread_ts, // Only set if valid
      })

      if (!res.ok) {
         logMessage(
            LogLevel.Error,
            `Slack API error: ${res.error ?? 'unknown error'}`
         )
      }

      logMessage(LogLevel.Info, `Sent message to Slack channel ${channel}`)
   } catch (error) {
      logMessage(LogLevel.Error, 'Error sending message to Slack', error)
   }
}

export async function sendBlockKitMessage(
   channel: string,
   blocks: any[],
   fallbackText: string,
   thread_ts?: string
): Promise<void> {
   try {
      if (!channel) {
         logMessage(LogLevel.Error, 'Slack channel not configured')
         return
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
      }

      logMessage(
         LogLevel.Info,
         `Sent Block Kit message to Slack channel ${channel}`
      )
   } catch (error) {
      logMessage(
         LogLevel.Error,
         'Error sending Block Kit message to Slack',
         error
      )
   }
}
