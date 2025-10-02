import { WebClient } from '@slack/web-api'
import { config } from '../config/config'
import { Message } from '../types/database'
import { logMessage, LogLevel } from './logger'

const slackToken = process.env.SLACK_BOT_TOKEN || ''
const slackClient = new WebClient(slackToken)

export async function sendToSlack(message: Message): Promise<void> {
   try {
      // Determine the channel and thread to post in
      // Default to general channel from config if none available
      const channel =
         message.platformData?.channelId ||
         message.channelId ||
         config.slack.channels.general
      const threadTs = message.threadId || undefined // Use message.threadId for threading

      await slackClient.chat.postMessage({
         channel: channel,
         text: message.content,
         thread_ts: threadTs,
      })

      logMessage(LogLevel.Info, `Sent message to Slack channel ${channel}`)
   } catch (error) {
      logMessage(LogLevel.Error, 'Error sending message to Slack', error)
   }
}
