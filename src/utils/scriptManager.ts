import { spawn, ChildProcess } from 'child_process'
import { logMessage, LogLevel, colors } from './logger'
import {
   getDbStartupScripts,
   saveStartupScript,
   deleteStartupScript as dbDeleteStartupScript,
   getStartupScript,
} from '../data'
import { StartupScript } from '../types/database'
import { config } from '../config/config'

const runningScripts: Map<string, ChildProcess> = new Map()
const persistentScripts: Map<string, ChildProcess> = new Map()
export async function initializePreDbScripts() {
   logMessage(
      LogLevel.Info,
      `${colors.cyan('ScriptManager')}: Initializing ${colors.yellow(
         'pre-database'
      )} startup scripts...`
   )
   const scripts = config.startupScripts?.filter((s) => s.stage === 'pre-db')
   if (scripts) {
      for (const script of scripts) {
         if (script.enabled) {
            const MAX_RETRIES = 3
            const RETRY_DELAY_MS = 2000
            let success = false
            for (let i = 0; i < MAX_RETRIES; i++) {
               const result = await startScript(script)
               if (!result.startsWith('Error')) {
                  success = true
                  break
               }
               logMessage(
                  LogLevel.Warn,
                  `${colors.cyan(
                     'ScriptManager'
                  )}: Failed to start pre-DB script '${colors.yellow(
                     script.name
                  )}'. Retrying in ${RETRY_DELAY_MS}ms... (${
                     i + 1
                  }/${MAX_RETRIES})`
               )
               await new Promise((resolve) =>
                  setTimeout(resolve, RETRY_DELAY_MS)
               )
            }
            if (!success) {
               logMessage(
                  LogLevel.Error,
                  `${colors.cyan(
                     'ScriptManager'
                  )}: Critical pre-DB script '${colors.yellow(
                     script.name
                  )}' failed to start after ${MAX_RETRIES} attempts. Terminating.`
               )
               process.exit(1)
            }
         } else {
            logMessage(
               LogLevel.Log,
               `${colors.cyan('ScriptManager')}: Script '${colors.yellow(
                  script.name
               )}' is ${colors.gray('disabled')}, skipping.`
            )
         }
      }
   }
   logMessage(
      LogLevel.Info,
      `${colors.cyan(
         'ScriptManager'
      )}: Pre-database startup scripts initialization complete.`
   )
}

export async function initializePostDbScripts() {
   logMessage(
      LogLevel.Info,
      `${colors.cyan('ScriptManager')}: Initializing ${colors.yellow(
         'post-database'
      )} startup scripts...`
   )
   const configScripts =
      config.startupScripts?.filter((s) => s.stage !== 'pre-db') || []
   const dbScripts = await getDbStartupScripts()

   const combinedScripts = [...configScripts]
   const configScriptNames = new Set(configScripts.map((s) => s.name))

   for (const dbScript of dbScripts) {
      if (!configScriptNames.has(dbScript.name)) {
         combinedScripts.push(dbScript)
      }
   }

   for (const script of combinedScripts) {
      if (script.enabled) {
         await startScript(script)
      }
   }
   logMessage(
      LogLevel.Info,
      `${colors.cyan(
         'ScriptManager'
      )}: Post-database startup scripts initialization complete.`
   )
}

export async function startScript(
   script: StartupScript | string
): Promise<string> {
   let scriptToStart: StartupScript | null = null
   if (typeof script === 'string') {
      scriptToStart = await getStartupScript(script)
   } else {
      scriptToStart = script
   }

   if (!scriptToStart) {
      return `Error: Script not found.`
   }

   const { name, command } = scriptToStart

   if (runningScripts.has(name)) {
      return `Script '${name}' is already running with PID ${
         runningScripts.get(name)?.pid
      }.`
   }

   logMessage(
      LogLevel.Info,
      `${colors.cyan(
         'ScriptManager'
      )}: Attempting to start script '${colors.yellow(
         name
      )}' with command: '${colors.green(command)}'`
   )
   try {
      const child = spawn(command, { shell: true, detached: true })
      runningScripts.set(name, child)

      if (scriptToStart.persistent) {
         persistentScripts.set(name, child)
      }

      scriptToStart.pid = child.pid
      scriptToStart.status = 'running'

      // Persist state for scripts that exist in the database
      const dbScript = await getStartupScript(name)
      if (dbScript) {
         dbScript.pid = child.pid
         dbScript.status = 'running'
         await saveStartupScript(dbScript)
      }

      child.unref()

      child.on('exit', async (code, signal) => {
         logMessage(
            LogLevel.Info,
            `${colors.cyan('ScriptManager')}: Script '${colors.yellow(
               name
            )}' (PID: ${colors.blue(
               child.pid
            )}) has exited with code ${colors.magenta(
               code
            )} and signal ${colors.magenta(signal)}.`
         )
         runningScripts.delete(name)
         const freshScript = await getStartupScript(name)
         if (freshScript) {
            freshScript.pid = undefined
            freshScript.status = code !== 0 ? 'error' : 'stopped'
            await saveStartupScript(freshScript)

            // If the script is persistent, attempt to restart it
            if (freshScript.persistent) {
               logMessage(
                  LogLevel.Info,
                  `${colors.cyan(
                     'ScriptManager'
                  )}: Persistent script '${colors.yellow(
                     name
                  )}' has exited. Attempting to restart in 5 seconds...`
               )
               setTimeout(() => {
                  startScript(name)
               }, 5000)
            }
         }
      })

      child.on('error', async (err) => {
         logMessage(
            LogLevel.Error,
            `${colors.cyan('ScriptManager')}: Script '${colors.yellow(
               name
            )}' (PID: ${colors.blue(
               child.pid
            )}) encountered an error: ${colors.red(err.message)}`
         )
         runningScripts.delete(name)
         const freshScript = await getStartupScript(name)
         if (freshScript) {
            freshScript.pid = undefined
            freshScript.status = 'error'
            await saveStartupScript(freshScript)
         }
      })

      return `Script '${name}' started with PID ${child.pid}.`
   } catch (error: any) {
      logMessage(
         LogLevel.Error,
         `${colors.cyan(
            'ScriptManager'
         )}: An error occurred while spawning script '${colors.yellow(
            name
         )}': ${colors.red(error.message)}`
      )
      scriptToStart.pid = undefined
      scriptToStart.status = 'error'

      // Persist error state for scripts that exist in the database
      const dbScript = await getStartupScript(name)
      if (dbScript) {
         dbScript.pid = undefined
         dbScript.status = 'error'
         await saveStartupScript(dbScript)
      }
      return `Error starting script '${name}': ${error.message}`
   }
}

export async function stopScript(name: string): Promise<string> {
   let script = await getStartupScript(name)
   if (!script) {
      return `Error: Script '${name}' not found.`
   }

   const child = runningScripts.get(name)
   if (!child || !child.pid) {
      return `Script '${name}' is not running.`
   }

   logMessage(
      LogLevel.Info,
      `${colors.cyan(
         'ScriptManager'
      )}: Attempting to stop script '${colors.yellow(
         script.name
      )}' (PID: ${colors.blue(child.pid)}).`
   )
   try {
      process.kill(-child.pid, 'SIGTERM')
      runningScripts.delete(name)
      script.pid = undefined
      script.status = 'stopped'
      await saveStartupScript(script)
      return `Script '${name}' (PID: ${child.pid}) stopped.`
   } catch (error: any) {
      logMessage(
         LogLevel.Error,
         `${colors.cyan(
            'ScriptManager'
         )}: An error occurred while stopping script '${colors.yellow(
            name
         )}' (PID: ${colors.blue(child.pid)}): ${colors.red(error.message)}`
      )
      script.status = 'error'
      await saveStartupScript(script)
      return `Error stopping script '${name}': ${error.message}`
   }
}

export async function restartScript(name: string): Promise<string> {
   logMessage(
      LogLevel.Info,
      `${colors.cyan(
         'ScriptManager'
      )}: Attempting to restart script: ${colors.yellow(name)}`
   )
   const stopResult = await stopScript(name)
   await new Promise((resolve) => setTimeout(resolve, 1000))
   const startResult = await startScript(name)
   return `Restart initiated for '${name}'. Stop result: ${stopResult}. Start result: ${startResult}.`
}

export async function createScript(
   name: string,
   command: string,
   enabled: boolean
): Promise<string> {
   const existingScript = await getStartupScript(name)
   if (existingScript) {
      return `Error: Script with name '${name}' already exists.`
   }

   const newScript: StartupScript = {
      name,
      command,
      enabled,
      status: 'stopped',
   }
   await saveStartupScript(newScript)
   return `Script '${name}' created successfully.`
}

export async function updateScript(
   name: string,
   newCommand?: string,
   newEnabled?: boolean
): Promise<string> {
   let script = await getStartupScript(name)
   if (!script) {
      return `Error: Script '${name}' not found.`
   }

   if (newCommand !== undefined) {
      script.command = newCommand
   }
   if (newEnabled !== undefined) {
      script.enabled = newEnabled
   }

   await saveStartupScript(script)
   return `Script '${name}' updated successfully.`
}

export async function deleteScript(name: string): Promise<string> {
   const script = await getStartupScript(name)
   if (!script) {
      return `Error: Script '${name}' not found.`
   }

   if (runningScripts.has(name)) {
      await stopScript(name)
   }

   const deleted = await dbDeleteStartupScript(name)
   if (deleted) {
      return `Script '${name}' deleted successfully.`
   } else {
      return `Error: Failed to delete script '${name}'.`
   }
}

export async function getScriptsStatus(): Promise<StartupScript[]> {
   const dbScripts = await getDbStartupScripts()
   const configScripts = config.startupScripts || []
   const combinedScripts = [...configScripts, ...dbScripts]

   const scriptMap = new Map(combinedScripts.map((s) => [s.name, s]))

   for (const script of combinedScripts) {
      const runningProcess = runningScripts.get(script.name)
      if (runningProcess && script.pid !== runningProcess.pid) {
         script.pid = runningProcess.pid
         script.status = 'running'
         if (!configScripts.find((cs) => cs.name === script.name)) {
            await saveStartupScript(script)
         }
      } else if (!runningProcess && script.status === 'running') {
         script.pid = undefined
         script.status = 'stopped'
         if (!configScripts.find((cs) => cs.name === script.name)) {
            await saveStartupScript(script)
         }
      }
   }
   return Array.from(scriptMap.values())
}

export async function waitForPersistentScripts() {
   const promises = Array.from(persistentScripts.values()).map((child) => {
      return new Promise<void>((resolve, reject) => {
         const timeout = setTimeout(() => {
            logMessage(
               LogLevel.Error,
               `Timed out waiting for persistent script to start`
            )
            reject(
               new Error('Timed out waiting for persistent script to start')
            )
         }, 10000) // 10 second timeout

         child.on('close', (code) => {
            clearTimeout(timeout)
            if (code === 0) {
               resolve()
            } else {
               reject(new Error(`Script exited with code ${code}`))
            }
         })

         child.on('error', (err) => {
            clearTimeout(timeout)
            reject(err)
         })

         // A small delay to allow the script to start and potentially error out
         setTimeout(() => {
            if (!child.killed) {
               clearTimeout(timeout)
               resolve()
            }
         }, 1000)
      })
   })

   await Promise.all(promises)
}
