import { spawn, ChildProcess } from 'child_process'
import { logMessage, LogLevel } from './logger'
import {
   getAllStartupScripts,
   saveStartupScript,
   deleteStartupScript,
   getStartupScript,
} from '../data'
import { StartupScript } from '../types/database'

const runningScripts: Map<string, ChildProcess> = new Map()

export async function initializeScripts() {
   logMessage(LogLevel.Info, 'Initializing startup scripts...')
   const scripts = await getAllStartupScripts()
   for (const script of scripts) {
      if (script.enabled) {
         await startScript(script.name)
      }
   }
   logMessage(LogLevel.Info, 'Startup scripts initialized.')
}

export async function startScript(name: string): Promise<string> {
   let script = await getStartupScript(name)
   if (!script) {
      return `Error: Script '${name}' not found.`
   }

   if (runningScripts.has(name)) {
      return `Script '${name}' is already running with PID ${
         runningScripts.get(name)?.pid
      }.`
   }

   logMessage(LogLevel.Info, `Starting script: ${script.name}`)
   try {
      const child = spawn(script.command, { shell: true, detached: true })
      runningScripts.set(name, child)

      script.pid = child.pid
      script.status = 'running'
      await saveStartupScript(script)

      child.unref() // Allow the parent to exit independently of the child

      child.on('exit', async (code, signal) => {
         logMessage(
            LogLevel.Info,
            `Script '${name}' (PID: ${child.pid}) exited with code ${code} and signal ${signal}`
         )
         runningScripts.delete(name)
         script = await getStartupScript(name) // Re-fetch to get latest state
         if (script) {
            script.pid = undefined
            script.status = code !== 0 ? 'error' : 'stopped'
            await saveStartupScript(script)
         }
      })

      child.on('error', async (err) => {
         logMessage(
            LogLevel.Error,
            `Failed to start script '${name}' (PID: ${child.pid}): ${err.message}`
         )
         runningScripts.delete(name)
         script = await getStartupScript(name)
         if (script) {
            script.pid = undefined
            script.status = 'error'
            await saveStartupScript(script)
         }
      })

      return `Script '${name}' started with PID ${child.pid}.`
   } catch (error: any) {
      logMessage(
         LogLevel.Error,
         `Error spawning script '${name}': ${error.message}`
      )
      script.pid = undefined
      script.status = 'error'
      await saveStartupScript(script)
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
      process.kill(-child.pid, 'SIGTERM') // Kill the process group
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
   // Give a small delay to ensure the process has fully terminated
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
   const scripts = await getAllStartupScripts()
   // Ensure the status of running scripts is up-to-date
   for (const script of scripts) {
      if (
         runningScripts.has(script.name) &&
         script.pid !== runningScripts.get(script.name)?.pid
      ) {
         // PID mismatch, update in DB
         script.pid = runningScripts.get(script.name)?.pid
         script.status = 'running'
         await saveStartupScript(script)
      } else if (
         !runningScripts.has(script.name) &&
         script.status === 'running'
      ) {
         // Script was running but is no longer tracked, mark as stopped/error
         script.pid = undefined
         script.status = 'stopped' // Assume stopped, could be error but we don't have exit code here
         await saveStartupScript(script)
      }
   }
   return getAllStartupScripts() // Re-fetch to get the latest updated statuses
}
