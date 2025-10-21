import { exec } from 'child_process'
import { promisify } from 'util'
import { waitForSudoPassword } from '../../../routes/auth/sudo'
import { logMessage, LogLevel } from '../../../utils/logger'

const execAsync = promisify(exec)

/**
 * The JSON schema definition for the run_in_terminal tool.
 * This is used by the AI model to understand how to call the tool.
 */
export const definition = {
   name: 'run_in_terminal',
   description:
      'Executes a shell command in the terminal and returns its output. Use this for tasks like checking file systems, running scripts, or checking system status.',
   parameters: {
      type: 'object',
      properties: {
         command: {
            type: 'string',
            description: 'The shell command to execute.',
         },
         statusActivity: {
            type: 'string',
            description:
               'A brief, user-facing message describing what action is being taken. (e.g., "Checking the server status...")',
         },
         statusCompletion: {
            type: 'string',
            description:
               'A brief, user-facing message describing the result of the action. (e.g., "Finished checking the server status.")',
         },
      },
      required: ['command', 'statusActivity', 'statusCompletion'],
   },
}

/**
 * Executes a shell command.
 * @param args The arguments for the tool.
 * @returns A string containing the stdout and stderr of the command.
 */
export async function run_in_terminal({
   command,
   statusActivity,
   statusCompletion,
}: {
   command: string
   statusActivity: string
   statusCompletion: string
}): Promise<string> {
   logMessage(LogLevel.Info, statusActivity)
   if (command.trim().startsWith('sudo')) {
      logMessage(
         LogLevel.Info,
         'Sudo command detected. Waiting for remote authentication...'
      )
      logMessage(
         LogLevel.Info,
         'Please go to the web interface to enter the sudo password.'
      )

      const password = await waitForSudoPassword()
      const commandWithPassword = `echo ${password} | sudo -S ${command.replace(
         'sudo',
         ''
      )}`

      const { stdout, stderr } = await execAsync(commandWithPassword)
      let result = ''
      if (stdout) {
         result += stdout
      }
      if (stderr) {
         result += `\n${stderr}`
      }
      logMessage(LogLevel.Info, statusCompletion)
      return result.trim()
   }

   const { stdout, stderr } = await execAsync(command)
   let result = ''
   if (stdout) {
      result += stdout
   }
   if (stderr) {
      result += `\n${stderr}`
   }
   logMessage(LogLevel.Info, statusCompletion)
   return result.trim()
}
