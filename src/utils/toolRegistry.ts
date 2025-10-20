import fs from 'fs'
import path from 'path'
import { logMessage, LogLevel, colors } from './logger'

export interface Tool {
   name: string
   definition: any // JSON schema for the tool definition
   execute: (args: any) => Promise<any>
}

const tools: Tool[] = []
let toolsLoaded = false

/**
 * Scans the tools directory, imports each tool, and registers it.
 * This function is idempotent and will only load tools once.
 */
export async function loadTools(): Promise<Tool[]> {
   if (toolsLoaded) {
      return tools
   }

   // Check if running from dist or src
   const isRunningInDist = __dirname.includes('dist')
   const toolsDir = path.resolve(
      process.cwd(),
      isRunningInDist ? 'dist/config/agents/tools' : 'src/config/agents/tools'
   )
   const fileExtension = isRunningInDist ? '.js' : '.ts'

   try {
      const toolFiles = fs
         .readdirSync(toolsDir)
         .filter((file) => file.endsWith(fileExtension))

      for (const file of toolFiles) {
         const toolName = path.basename(file, fileExtension)
         try {
            const toolModule = await import(path.join(toolsDir, file))
            const execute = toolModule[toolName]
            const definition = toolModule.definition

            if (
               typeof execute === 'function' &&
               definition &&
               definition.name
            ) {
               tools.push({
                  name: definition.name,
                  definition,
                  execute,
               })
               logMessage(
                  LogLevel.Info,
                  `Successfully loaded tool: ${colors.green(definition.name)}`
               )
            } else {
               logMessage(
                  LogLevel.Info,
                  `Tool ${colors.yellow(
                     toolName
                  )} from ${file} is missing its function export or a valid 'definition' export.`
               )
            }
         } catch (error) {
            logMessage(
               LogLevel.Error,
               `Error loading tool from ${colors.red(file)}:`,
               error
            )
         }
      }
   } catch (error: any) {
      // If the directory doesn't exist, it's not a critical error.
      if (error.code === 'ENOENT') {
         logMessage(
            LogLevel.Info,
            `Tools directory not found at ${colors.yellow(
               toolsDir
            )}. No tools will be loaded.`
         )
      } else {
         logMessage(
            LogLevel.Error,
            `Error reading tools directory at ${colors.red(toolsDir)}:`,
            error
         )
      }
   }

   toolsLoaded = true
   return tools
}

/**
 * Returns the JSON schema definitions for all loaded tools.
 */
export function getToolDefinitions(): any[] {
   return tools.map((tool) => tool.definition)
}

/**
 * Executes a tool by name with the given arguments.
 * @param name The name of the tool to execute.
 * @param args The arguments to pass to the tool.
 * @returns The result of the tool's execution.
 */
export async function executeTool(name: string, args: any): Promise<any> {
   const tool = tools.find((t) => t.name === name)
   if (!tool) {
      const errorMsg = `Tool not found: ${name}`
      logMessage(LogLevel.Error, `Tool not found: ${colors.red(name)}`)
      throw new Error(errorMsg)
   }
   try {
      return await tool.execute(args)
   } catch (error) {
      const errorMsg = `Error executing tool ${name}:`
      logMessage(
         LogLevel.Error,
         `Error executing tool ${colors.red(name)}:`,
         error
      )
      throw error
   }
}
