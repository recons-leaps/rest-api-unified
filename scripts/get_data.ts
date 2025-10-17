import net from 'net'
import { exec, ChildProcess } from 'child_process'
import * as data from '../src/data'
import { config, development } from '../src/config/config'
import { closeMongoConnection } from '../src/data'

let tunnelProcess: ChildProcess | null = null

const PROCESSOR_NAME = 'ergo'

/**
 * Checks if a port is open on localhost.
 * @param port The port to check.
 * @returns A promise that resolves to true if the port is open, false otherwise.
 */
function isPortOpen(port: number): Promise<boolean> {
   return new Promise((resolve) => {
      const socket = new net.Socket()
      socket.setTimeout(1000) // 1 second timeout

      socket.on('connect', () => {
         socket.destroy()
         resolve(true)
      })

      socket.on('timeout', () => {
         socket.destroy()
         resolve(false)
      })

      socket.on('error', () => {
         resolve(false)
      })

      socket.connect(port, '127.0.0.1')
   })
}

/**
 * Finds and executes the database SSH tunnel command from the config.
 */
function startDatabaseTunnel(): Promise<void> {
   return new Promise((resolve, reject) => {
      const dbTunnelScript = config.startupScripts.find(
         (script) => script.name === 'database_ssh_tunnel'
      )

      if (!dbTunnelScript) {
         const errorMsg =
            'Error: "database_ssh_tunnel" script not found in config.'
         console.error(errorMsg)
         return reject(new Error(errorMsg))
      }

      console.log('Starting database SSH tunnel...')
      tunnelProcess = exec(dbTunnelScript.command)

      tunnelProcess.on('error', (err) => {
         console.error('Failed to start database tunnel:', err)
         reject(err)
      })

      // Give the tunnel a moment to establish
      setTimeout(() => {
         console.log('Database tunnel should be active.')
         resolve()
      }, 2000) // Wait 2 seconds
   })
}

/**
 * Main function to run the script.
 */
async function main() {
   const functionName = process.argv[2]

   if (!functionName) {
      console.error(
         'Please provide a function name to call from src/data/index.ts'
      )
      console.log(
         'Example: ts-node scripts/get_data.ts getAndMarkNextUnprocessedAgentMessage'
      )
      process.exit(1)
   }

   if (typeof (data as any)[functionName] !== 'function') {
      console.error(
         `Error: Function "${functionName}" does not exist in src/data/index.ts`
      )
      process.exit(1)
   }

   try {
      const mongoPort = development.ports.mongodb
      const isMongoUp = await isPortOpen(mongoPort)

      if (!isMongoUp) {
         console.log(
            `MongoDB port ${mongoPort} is not open. Attempting to start SSH tunnel.`
         )
         await startDatabaseTunnel()
         await new Promise((res) => setTimeout(res, 1000)) // Wait a bit more
         const isMongoUpAfterTunnel = await isPortOpen(mongoPort)
         if (!isMongoUpAfterTunnel) {
            console.error(
               'Failed to establish database connection even after starting the tunnel.'
            )
            process.exit(1)
         }
      } else {
         console.log(`MongoDB port ${mongoPort} is open.`)
      }

      console.log(`Calling data function: ${functionName}`)

      let result: any

      if (functionName === 'getAndMarkNextUnprocessedAgentMessage') {
         result = await data.getAndMarkNextUnprocessedAgentMessage(
            null,
            PROCESSOR_NAME,
            config.slack.bot.user_id,
            config.slack.team_id
         )
      } else if (functionName === 'getUnprocessedAgentMessages') {
         result = await data.getUnprocessedAgentMessages(
            null,
            PROCESSOR_NAME,
            config.slack.bot.user_id,
            config.slack.team_id
         )
      } else {
         const args = process.argv.slice(3)
         result = await (data as any)[functionName](...args)
      }

      console.log('--- Result ---')
      console.log(JSON.stringify(result, null, 2))
   } catch (error) {
      console.error('An error occurred:', error)
      process.exit(1)
   } finally {
      await closeMongoConnection()
      console.log('--- Connection Closed ---')
      if (tunnelProcess) {
         console.log('Closing SSH tunnel...')
         tunnelProcess.kill()
      }
   }
}

main()
