// src/middleware/proxy.ts
import { Request, Response, NextFunction } from 'express'
import { createProxyMiddleware, Options } from 'http-proxy-middleware'
import { proxyManager } from '../utils/proxyManager'

export const proxyMiddleware = (
   req: Request,
   res: Response,
   next: NextFunction
) => {
   const { target, enabled } = proxyManager.getConfig()

   if (enabled && target) {
      const options: Options = {
         target,
         changeOrigin: true,
         pathRewrite: {
            '^/messages/slack': '/messages/slack',
         },
      }
      return createProxyMiddleware(options)(req, res, next)
   }

   next()
}
