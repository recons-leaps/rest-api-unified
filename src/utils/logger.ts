import util from 'util'
import chalk from 'chalk'
import fs from 'fs'
import path from 'path'
import { config } from '../config/config'
import { sendErrorToSlack } from './slack'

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

export function logMessage(level: LogLevel, ...args: any[]) {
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
      sendErrorToSlack(args)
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
