import dotenv from 'dotenv'
dotenv.config() // Load environment variables from .env file

import * as slack from '../src/utils/slack'
import { inspect } from 'util'

// Dynamically find all exported functions that start with "get"
const availableFunctions = Object.keys(slack).filter(
   (key) => typeof (slack as any)[key] === 'function' && key.startsWith('get')
)

/**
 * Main function to run the script.
 */
async function main() {
   const functionName = process.argv[2]

   if (!functionName) {
      console.error(
         'Please provide a function name to call from src/utils/slack.ts'
      )
      console.log('\nAvailable functions:')
      availableFunctions.forEach((name) => console.log(`- ${name}`))
      console.log(
         '\nExample: ts-node scripts/get_slack.ts getSlackChannelMembers <channelId>'
      )
      process.exit(1)
   }

   if (typeof (slack as any)[functionName] !== 'function') {
      console.error(
         `Error: Function "${functionName}" does not exist or is not an exported function in src/utils/slack.ts`
      )
      console.log('\nAvailable functions:')
      availableFunctions.forEach((name) => console.log(`- ${name}`))
      process.exit(1)
   }

   try {
      const args = process.argv.slice(3)
      console.log(
         `Calling slack function: ${functionName} with args: ${args.join(', ')}`
      )

      const result = await (slack as any)[functionName](...args)

      console.log('--- Result ---')
      // Use util.inspect for better object logging, especially for large objects
      console.log(inspect(result, { depth: null, colors: true }))
   } catch (error) {
      console.error('An error occurred:', error)
      process.exit(1)
   }
}

main()
