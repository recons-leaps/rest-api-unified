import { promises as fs } from 'fs'
import * as path from 'path'
import { interpolatePrompt } from '../src/utils/promptInterpolator'
import 'dotenv/config'

/**
 * Reads the ergo.md agent personality file, interpolates it, and prints the result to the console.
 */
async function generatePrompt(): Promise<void> {
   try {
      const promptFilePath = path.resolve(
         __dirname,
         '../src/config/agents/ergo.md'
      )
      const promptTemplate = await fs.readFile(promptFilePath, 'utf-8')
      const interpolatedPrompt = await interpolatePrompt(promptTemplate)
      console.log(interpolatedPrompt)
   } catch (error) {
      console.error('Error generating prompt:', error)
      process.exit(1)
   }
}

generatePrompt()
