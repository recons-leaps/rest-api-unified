// src/middleware/proxy.ts
import { Request, Response, NextFunction } from 'express'
import { createProxyMiddleware, Options } from 'http-proxy-middleware'
import { proxyManager } from '../utils/proxyManager'
import { LogLevel, logMessage } from '../utils/logger'

export const proxyMiddleware = (
   req: Request,
   res: Response,
   next: NextFunction
) => {
   const { target, enabled } = proxyManager.getConfig()

   logMessage(
      LogLevel.Info,
      'Proxy Middleware:',
      target,
      'Enabled:',
      enabled,
      req?.body?.event
   )
   if (enabled && target) {
      const options: Options = {
         target,
         changeOrigin: true, // Set to true to correctly handle host headers
         pathRewrite: {
            // Rewrite the path to remove the '/messages' prefix
            '^/messages/slack': '/messages/slack',
            '^/slack': '/messages/slack',
         },
      }
      return createProxyMiddleware(options)(req, res, next)
   }

   next()
}
