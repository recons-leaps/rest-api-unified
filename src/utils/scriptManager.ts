import { spawn, ChildProcess } from 'child_process'
import { logMessage, LogLevel } from './logger'
import {
   getDbStartupScripts,
   saveStartupScript,
   deleteStartupScript,
   getStartupScript,
} from '../data'
import { StartupScript } from '../types/database'
import { config } from '../config/config'

const runningScripts: Map<string, ChildProcess> = new Map()

export async function initializePreDbScripts() {
   logMessage(LogLevel.Info, 'Initializing pre-database startup scripts...')
   const scripts = config.startupScripts?.filter((s) => s.stage === 'pre-db')
   if (scripts) {
      for (const script of scripts) {
         if (script.enabled) {
            await startScript(script)
         } else {
            logMessage(LogLevel.Log, `${script?.name} disabled.`)
         }
      }
   }
   logMessage(LogLevel.Info, 'Pre-database startup scripts initialized.')
}

export async function initializePostDbScripts() {
   logMessage(LogLevel.Info, 'Initializing post-database startup scripts...')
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
   logMessage(LogLevel.Info, 'Post-database startup scripts initialized.')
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

   logMessage(LogLevel.Info, `Starting script: ${name}`)
   try {
      const child = spawn(command, { shell: true, detached: true })
      runningScripts.set(name, child)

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
            `Script '${name}' (PID: ${child.pid}) exited with code ${code} and signal ${signal}`
         )
         runningScripts.delete(name)
         const freshScript = await getStartupScript(name)
         if (freshScript) {
            freshScript.pid = undefined
            freshScript.status = code !== 0 ? 'error' : 'stopped'
            await saveStartupScript(freshScript)
         }
      })

      child.on('error', async (err) => {
         logMessage(
            LogLevel.Error,
            `Failed to start script '${name}' (PID: ${child.pid}): ${err.message}`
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
         `Error spawning script '${name}': ${error.message}`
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
      `Stopping script: ${script.name} (PID: ${child.pid})`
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
         `Error stopping script '${name}' (PID: ${child.pid}): ${error.message}`
      )
      script.status = 'error'
      await saveStartupScript(script)
      return `Error stopping script '${name}': ${error.message}`
   }
}

export async function restartScript(name: string): Promise<string> {
   logMessage(LogLevel.Info, `Restarting script: ${name}`)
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

   const deleted = await deleteStartupScript(name)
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
