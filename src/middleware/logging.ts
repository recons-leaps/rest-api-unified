import { Request, Response, NextFunction } from 'express'
import { logMessage, LogLevel } from '../utils/logger'

export const loggingMiddleware = (
   req: Request,
   res: Response,
   next: NextFunction
) => {
   const { method, url } = req
   logMessage(LogLevel.Info, `Incoming request: ${method} ${url}`)
   next()
}
