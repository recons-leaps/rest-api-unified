// eslint-disable-next-line @typescript-eslint/no-var-requires
const pkg = require('../../package.json')
import util from 'util'
import chalk from 'chalk'
import fs from 'fs'
import path from 'path'
import { config } from '../config/config'

import { dispatchMessage } from './dispatcher'
import { Message } from '../types/database'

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

export const colors = {
   red: chalk.red,
   green: chalk.green,
   yellow: chalk.yellow,
   blue: chalk.blue,
   magenta: chalk.magenta,
   cyan: chalk.cyan,
   white: chalk.white,
   gray: chalk.gray,
   redBright: chalk.redBright,
   greenBright: chalk.greenBright,
   yellowBright: chalk.yellowBright,
   blueBright: chalk.blueBright,
   magentaBright: chalk.magentaBright,
   cyanBright: chalk.cyanBright,
   whiteBright: chalk.whiteBright,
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
         cacheOptions: { cache: true, expirationMs: 3600000 },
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
export async function logIntroduction(options?: { dispatch?: boolean }) {
   const authorLinePlain = `Author: ${pkg?.author?.name}`
   const infoLines = [
      pkg.description,
      `Author: ${colors.cyan(pkg?.author?.name)}`,
      `Version: ${colors.yellow(pkg.version)}`,
      `Copyright: ${colors.magenta(`\u00A9 ${new Date().getFullYear()}`)}`,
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

   const apiEnv =
      process.env.REST_API_ENVIRONMENT === 'development'
         ? 'development'
         : 'production'
   const nodeEnv = process.env.NODE_ENV || 'not set'

   const envInfoLines = [
      `REST API Environment: ${colors.yellow(apiEnv)}`,
      `Node Environment: ${colors.yellow(nodeEnv)}`,
   ]

   const plainEnvInfoLines = [
      `REST API Environment: ${apiEnv}`,
      `Node Environment: ${nodeEnv}`,
   ]

   const envMaxLength = Math.max(
      ...plainEnvInfoLines.map((line) => line.length)
   )
   const envHorizontalRule = `+${'-'.repeat(envMaxLength + 2)}+`

   const envTableContent = envInfoLines
      .map((line, index) => {
         const padding = ' '.repeat(
            envMaxLength - plainEnvInfoLines[index].length
         )
         return `| ${line}${padding} |`
      })
      .join('\n')

   const envTable = `\n${envHorizontalRule}\n${envTableContent}\n${envHorizontalRule}`
   logMessage(LogLevel.Info, envTable)

   if (options?.dispatch) {
      const authorString =
         typeof pkg.author === 'string'
            ? pkg.author
            : `${pkg.author.name} <${pkg.author.email}>${
                 pkg.author.slack ? ` (<@${pkg.author.slack}>)` : ''
              }`

      const blocks = [
         {
            type: 'divider',
         },
         {
            type: 'header',
            text: {
               type: 'plain_text',
               text: `${pkg.description}`,
               emoji: true,
            },
         },
         {
            type: 'section',
            text: {
               type: 'mrkdwn',
               text: `Deployed \`${
                  process.env.GIT_BRANCH || 'unknown'
               }\` branch to \`${
                  process?.env?.REST_API_ENVIRONMENT
               }\` successfully.`,
            },
         },

         {
            type: 'section',
            fields: [
               {
                  type: 'mrkdwn',
                  text: `*Platform Version*\n${pkg.version}`,
               },
               {
                  type: 'mrkdwn',
                  text: `*Author*\n${authorString}`,
               },
               {
                  type: 'mrkdwn',
                  text: `*Copyright* © ${new Date().getFullYear()}`,
               },
            ],
         },
         {
            type: 'divider',
         },
      ]

      await dispatchMessage({
         message: {
            platform: 'slack',
            sender: { type: 'system' },
            recipients: [],
            role: 'assistant',
            content: `${pkg.name} v${pkg.version} initialized.`,
            blocks: blocks,
            timestamp: new Date(),
            platformData: {
               channel: config.slack.channels.general,
               team_id: config.slack.team_id,
            },
            processedBy: ['system', config.name],
            metadata: {},
            rawEvent: {},
            channelId: config.slack.channels.general,
         },
         transmit: options?.dispatch,
         store: false,
      })
   }
   await new Promise((resolve) => setTimeout(resolve, 2000))
}
