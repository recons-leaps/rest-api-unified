import util from 'util'
import chalk from 'chalk'
import fs from 'fs'
import path from 'path'
import { config } from '../config/config'
import { sendErrorToSlack } from './slack'
import { dispatchMessage } from './dispatcher'
import { Message } from '../types/database'
import { pkg } from '..'

export enum LogLevel {
   Log = 'log',
   Info = 'info',
   Warn = 'warn',
   Debug = 'debug',
   Error = 'error',
   Exception = 'exception',
}

const levelColors = {
   [LogLevel.Log]: chalk.white,
   [LogLevel.Info]: chalk.blue,
   [LogLevel.Warn]: chalk.yellow,
   [LogLevel.Debug]: chalk.cyan,
   [LogLevel.Error]: chalk.red,
   [LogLevel.Exception]: chalk.magenta,
}

/**
 * Writes a log message to a file in the configured logPath.
 * Each file is named with a prefix and the current day (YYYY-MM-DD) to group logs by day.
 */
export function writeLog(level: LogLevel, ...args: any[]) {
   const logsDir = path.resolve(config.logPath)

   if (config?.loggingEnabled) {
      if (!fs.existsSync(logsDir)) {
         fs.mkdirSync(logsDir, { recursive: true })
      }

      const dateStamp = new Date().toISOString().slice(0, 10) // YYYY-MM-DD
      const filename = `log-${dateStamp}.txt`
      const filePath = path.join(logsDir, filename)

      const content = args
         .map((arg) => {
            if (typeof arg === 'object') {
               return util.inspect(arg, { colors: false, depth: 10 })
            }
            return arg.toString()
         })
         .join(' ')

      const logEntry = `[${level.toUpperCase()}] [${new Date().toISOString()}] ${content}\n`

      fs.appendFileSync(filePath, logEntry)
   }
}

export async function logMessage(level: LogLevel, ...args: any[]) {
   const color = levelColors[level] || chalk.white
   const coloredLevel = color(`[${level.toUpperCase()}]`)
   const formattedArgs = args.map((arg) => {
      if (typeof arg === 'object') {
         return util.inspect(arg, { colors: true, depth: 10 })
      }
      return arg
   })
   console.log(coloredLevel, ...formattedArgs)
   if (config?.loggingToSlackEnabled && level === LogLevel.Error) {
      const errorMessage = args
         .map((arg) => {
            if (typeof arg === 'object') {
               return util.inspect(arg, { colors: false, depth: 10 })
            }
            return arg.toString()
         })
         .join(' ')

      const fallbackText = `My agent program has experienced an exception. Error: ${errorMessage}`
      const errorMessageToSave: Message = {
         platform: 'slack',
         sender: { type: 'system' },
         recipients: [],
         role: 'assistant', // Log as assistant to make it processable
         content: fallbackText,
         timestamp: new Date(),
         platformData: {
            channel: config.slack.channels.errors,
            team_id: config.slack.team_id,
            blocks: [
               {
                  type: 'section',
                  text: {
                     type: 'mrkdwn',
                     text: `My agent program has experienced an exception. Before proceeding with resolving the issue, I must wait for authorization from my developer <@${config?.slack?.tj_user_id}>.`,
                  },
               },
               {
                  type: 'section',
                  text: {
                     type: 'mrkdwn',
                     text: `\`\`\`\n${errorMessage}\n\`\`\``,
                  },
               },
            ],
         },
         processedBy: ['system', config.name],
         metadata: {},
         rawEvent: {},
      }
      await dispatchMessage({
         message: errorMessageToSave,
         transmit: true,
         store: true,
         cacheOptions: { cache: true },
      })
   }
   writeLog(level, ...args)
}

export interface PrintOptions {
   level: LogLevel
   verbose?: boolean
   args: any[]
}

export const print = ({ level, verbose, args }: PrintOptions) => {
   // Currently ignoring verbose but can be extended
   logMessage(level, ...args)
}
export async function logIntroduction() {
   const authorLine = `Author: ${util.inspect(pkg.author, {
      colors: true,
      depth: 10,
   })}`
   const authorLinePlain = `Author: ${util.inspect(pkg.author, {
      colors: false,
      depth: 10,
   })}`

   const infoLines = [
      pkg.description,
      authorLine,
      `Version: ${pkg.version}`,
      `Copyright: \u00A9 ${new Date().getFullYear()}`,
   ]

   const plainInfoLines = [
      pkg.description,
      authorLinePlain,
      `Version: ${pkg.version}`,
      `Copyright: \u00A9 ${new Date().getFullYear()}`,
   ]

   const maxLength = Math.max(...plainInfoLines.map((line) => line.length))
   const horizontalRule = `+${'-'.repeat(maxLength + 2)}+`

   const tableContent = infoLines
      .map((line, index) => {
         const padding = ' '.repeat(maxLength - plainInfoLines[index].length)
         return `| ${line}${padding} |`
      })
      .join('\n')

   const table = `\n${horizontalRule}\n${tableContent}\n${horizontalRule}`
   logMessage(LogLevel.Info, table)
}
