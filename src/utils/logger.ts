import util from 'util'
import chalk from 'chalk'

export enum LogLevel {
   Log = 'log',
   Info = 'info',
   Warn = 'warn',
   Debug = 'debug',
   Error = 'error',
}

const levelColors = {
   [LogLevel.Log]: chalk.white,
   [LogLevel.Info]: chalk.blue,
   [LogLevel.Warn]: chalk.yellow,
   [LogLevel.Debug]: chalk.cyan,
   [LogLevel.Error]: chalk.red,
}

export function logMessage(level: LogLevel, ...args: any[]) {
   const color = levelColors[level] || chalk.white
   const coloredLevel = color(`[${level.toUpperCase()}]`)
   const formattedArgs = args.map((arg) => {
      if (typeof arg === 'object') {
         return util.inspect(arg, { colors: true, depth: 4 })
      }
      return arg
   })
   console.log(coloredLevel, ...formattedArgs)
}
