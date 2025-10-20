import { Command } from 'commander';
import {
   connectToMongo,
   getMessageCollection,
   getAllMessagesInThread,
} from '../data';
import { Message } from '../types/database';
import { config } from '../config/config';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const packageJson = require('../../package.json');

const program = new Command();

program
    .name('ergo-inspect')
    .description('CLI utility for inspecting and processing Ergo agent conversations.')
    .version(packageJson.version);

const userMap = new Map(
   config.slack.users.map((user) => [user.user_id, user.name])
)

program
   .command('inspect-channel <channelIdentifier>')
   .description(
      'Fetch and display all conversations in a channel hierarchically. Accepts channel ID or name.'
   )
   .action(async (channelIdentifier) => {
      await connectToMongo()

      let channelId = channelIdentifier
      // Check if the channelIdentifier is a known channel name
      const channelName = Object.keys(config.slack.channels).find(
         (key) => key === channelIdentifier
      )

      if (channelName) {
         channelId =
            config.slack.channels[
               channelName as keyof typeof config.slack.channels
            ]
         console.log(`Inspecting channel: #${channelName} (Resolved ID: ${channelId})`)
      } else {
         console.log(`Inspecting channel: ${channelId}`)
      }

      console.log(`Using channel ID for query: ${channelId}`)

      const collection = await getMessageCollection()
      const messages = await collection
         .find({ channelId })
         .sort({ timestamp: -1 })
         .toArray()

      const threads: { [key: string]: Message[] } = {}
      const rootMessages: Message[] = []

      messages.forEach((message) => {
         if (message.threadId && message.threadId !== message.id) {
            if (message.threadId) {
               if (!threads[message.threadId]) {
                  threads[message.threadId] = []
               }
               threads[message.threadId].push(message)
            }
         } else {
            rootMessages.push(message)
         }
      })

      const conversationView = rootMessages.map((rootMessage) => {
         if (rootMessage.id) {
            return {
               ...rootMessage,
               replies: threads[rootMessage.id] || [],
            }
         }
         return rootMessage
      })

      const displayData: { [key: string]: string }[] = []
      conversationView.forEach((conversation) => {
         const content = conversation.platformData?.blocks
            ? '[Block Kit]'
            : (conversation.content || '').substring(0, 80)
         const senderId =
            (conversation.sender as any).slack || conversation.sender.type
         const senderName = userMap.get(senderId) || senderId
         const timestamp = new Date(conversation.timestamp).toLocaleString(
            'en-US',
            { timeZone: 'America/Los_Angeles' }
         )

         displayData.push({
            'Thread ID': conversation.threadId || conversation.id || '',
            'Message': content,
            'Sender': senderName,
            'Timestamp': timestamp,
         })

         const replies = (conversation as any).replies
         if (replies) {
            replies.forEach((reply: Message) => {
               const replyContent = reply.platformData?.blocks
                  ? '[Block Kit]'
                  : (reply.content || '').substring(0, 80)
               const replySenderId =
                  (reply.sender as any).slack || reply.sender.type
               const replySenderName =
                  userMap.get(replySenderId) || replySenderId
               const replyTimestamp = new Date(reply.timestamp).toLocaleString(
                  'en-US',
                  { timeZone: 'America/Los_Angeles' }
               )

               displayData.push({
                  'Thread ID': '',
                  'Message': `  -> ${replyContent}`,
                  'Sender': replySenderName,
                  'Timestamp': replyTimestamp,
               })
            })
         }
      })

      console.table(displayData)
      process.exit(0)
   })

program
   .command('inspect-thread <threadId>')
   .description('Fetch and display all messages in a specific thread.')
   .action(async (threadId) => {
      console.log(`Inspecting thread: ${threadId}`)
      await connectToMongo()
      const messages = await getAllMessagesInThread(threadId)
      console.log(JSON.stringify(messages, null, 2))
      process.exit(0)
   })

program
   .command('process-thread <threadId>')
   .description('Manually trigger the agent to process a specific thread.')
   .action(async (threadId) => {
      console.log(`Processing thread: ${threadId}`)
      await connectToMongo()
      const { periodicCheck } = await import('../utils/periodicChecker')
      await periodicCheck()
      console.log('Processing complete.')
      process.exit(0)
   })

program.parse(process.argv)
