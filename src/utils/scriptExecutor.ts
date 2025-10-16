import { exec } from 'child_process'
import { config } from '../config/config'
import { logMessage, LogLevel } from './logger'

// Define interface for startup scripts
export interface StartupScript {
   name: string
   command: string
   enabled?: boolean
}
// Execute startup scripts defined in config
export const executeStartupScripts = () => {
   logMessage(LogLevel.Info, 'Executing startup scripts...')
   config.startupScripts.forEach((script: StartupScript) => {
      if (script.enabled) {
         logMessage(LogLevel.Info, `Executing startup script: ${script.name}`)
         const child = exec(script.command, (error, stdout, stderr) => {
            if (error) {
               const errorMessage = error.message
               const isExpectedSshError = errorMessage.includes(
                  'Command failed: ssh -N -R 3001:localhost:1986 tj@api.tjcoder.com'
               )

               if (isExpectedSshError) {
                  logMessage(
                     LogLevel.Debug, // Log as Debug to omit from normal output
                     `Expected error in script ${script.name}, continuing: ${errorMessage}`
                  )
               } else {
                  logMessage(
                     LogLevel.Error,
                     `Error in script ${script.name}, continuing: ${errorMessage}`
                  )
               }
               // Do NOT terminate process on error
               return
            }
            if (stdout)
               logMessage(
                  LogLevel.Debug,
                  `Output from script ${script.name}: ${stdout}`
               )
            if (stderr)
               logMessage(
                  LogLevel.Warn,
                  `Error output from script ${script.name}: ${stderr}`
               )
         })

         child.on('exit', (code) => {
            logMessage(
               LogLevel.Info,
               `Script ${script.name} exited with code ${code}`
            )
         })
      } else {
         logMessage(
            LogLevel.Info,
            `Skipping startup script: ${script.name} (disabled)`
         )
      }
   })
}
