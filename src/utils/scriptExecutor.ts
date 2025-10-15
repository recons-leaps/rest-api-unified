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
               logMessage(
                  LogLevel.Error,
                  `Error in script ${script.name}, continuing: ${error.message}`
               )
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
