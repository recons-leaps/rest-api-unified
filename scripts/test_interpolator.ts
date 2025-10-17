import { interpolatePrompt } from '../src/utils/promptInterpolator'
import { promises as fs } from 'fs'
import path from 'path'
import { Message } from '../src/types/database'
import { connectToMongo } from '../src/data'
import { Db } from 'mongodb'
import { executeStartupScripts } from '../src/utils/scriptExecutor'

async function testInterpolator() {
   let db: Db | undefined
   try {
      // Execute startup scripts to establish tunnels, etc.
      executeStartupScripts()

      // Wait for the SSH tunnel to establish
      await new Promise((resolve) => setTimeout(resolve, 5000))

      console.log('Connecting to MongoDB...')
      // Connect to MongoDB and get the Db instance
      db = await connectToMongo()
      console.log('Successfully connected to MongoDB.')
      const messagesCollection = db.collection<Message>('messages')

      console.log('Finding the most recent message...')
      // Find the most recent message from the user to get a valid channelId
      const lastMessage = await messagesCollection.findOne(
         { 'sender.slack': 'U088DSKB9NJ' },
         { sort: { timestamp: -1 } }
      )

      if (!lastMessage) {
         console.log('No recent message found to test with.')
         return
      }
      console.log('Found the most recent message.')

      const channelId = lastMessage.channelId
      if (!channelId) {
         console.log('Found a message, but it has no channelId.')
         return
      }

      console.log(`Using channelId: ${channelId} for testing.`)

      const promptFilePath = path.resolve(
         process.cwd(),
         'src/config/agents/ergo.md'
      )
      console.log('Reading the prompt file...')
      const rawPrompt = await fs.readFile(promptFilePath, 'utf-8')
      console.log('Successfully read the prompt file.')

      console.log('Interpolating the prompt...')
      const interpolatedPrompt = await interpolatePrompt(
         rawPrompt,
         path.dirname(promptFilePath),
         {
            channelId,
         } as Message,
         db // Pass the existing database connection
      )
      console.log('Successfully interpolated the prompt.')

      console.log('\n--- Interpolated Prompt ---')
      console.log(interpolatedPrompt)
      console.log('--- End Interpolated Prompt ---\n')
   } catch (error) {
      console.error('Error during test:', error)
   } finally {
      // The connectToMongo function manages the connection, so we don't need to close it here.
      console.log('Test script finished.')
   }
}

testInterpolator()
