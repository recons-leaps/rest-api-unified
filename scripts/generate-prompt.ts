import { promises as fs } from 'fs'
import * as path from 'path'
import { interpolatePrompt } from '../src/utils/promptInterpolator'
import 'dotenv/config'
import { ensureServerRunning } from '../src/index'
import { connectToMongo } from '../src/data'
import { Message } from '../src/types/database'
import { config } from '../src/config/config'

/**
 * Reads the ergo.md agent personality file, interpolates it, and prints the result to the console.
 */
async function generatePrompt(): Promise<void> {
   try {
      await ensureServerRunning()

      // Try to connect to MongoDB, but don't fail immediately if it's not available.
      // Retry for up to 15 seconds before proceeding without a DB connection.
      let db = null
      const dbDeadline = Date.now() + 15000
      while (Date.now() < dbDeadline) {
         try {
            // eslint-disable-next-line no-await-in-loop
            db = await connectToMongo()
            break
         } catch (err) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 1000))
         }
      }

      const promptFilePath = path.resolve(
         __dirname,
         '../src/config/agents/ergo.md'
      )
      const promptTemplate = await fs.readFile(promptFilePath, 'utf-8')

      const mockMessage: Message = {
         sender: { type: 'user' },
         recipients: [],
         role: 'user',
         content: 'Test message',
         timestamp: new Date(),
         platform: 'slack',
         platformData: {
            channelId: config.slack.channels.general,
         },
         processedBy: [],
         metadata: {},
         rawEvent: {},
      }

      const interpolatedPrompt = await interpolatePrompt(
         promptTemplate,
         path.dirname(promptFilePath),
         mockMessage,
         db || undefined
      )
      console.log(interpolatedPrompt)
      // The server will keep this script running, so we need to exit explicitly.
      process.exit(0)
   } catch (error) {
      console.error('Error generating prompt:', error)
      process.exit(1)
   }
}

generatePrompt()
