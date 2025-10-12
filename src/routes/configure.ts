// src/routes/configure.ts
import { Router, Request, Response } from 'express'
import { proxyManager } from '../utils/proxyManager'
import { config } from '../config/config'
import {
   startPeriodicChecker,
   stopPeriodicChecker,
} from '../utils/periodicChecker'

const router = Router()

router.post('/proxy', (req: Request, res: Response) => {
   const { host, port, enabled, apiKey } = req.query as unknown as ProxyQuery

   if (!apiKey || !config.api.keys.some((k) => k.key === apiKey)) {
      return res.status(401).json({ error: 'Unauthorized' })
   }

   const isEnabled = enabled === 'true'

   if (isEnabled && (!host || !port)) {
      return res
         .status(400)
         .json({ error: 'Host and port are required when enabling proxy' })
   }

   proxyManager.setConfig(host, parseInt(port, 10), isEnabled)

   if (isEnabled) {
      stopPeriodicChecker()
   } else {
      startPeriodicChecker()
   }

   res.status(200).json({
      message: `Proxy ${isEnabled ? 'enabled' : 'disabled'}`,
      config: proxyManager.getConfig(),
   })
})

interface ProxyQuery {
   host: string
   port: string
   enabled: string
   apiKey: string
}

export default router
