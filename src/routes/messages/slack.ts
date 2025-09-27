import { Router, Request, Response } from 'express'
import { config } from '../../config/config'
import { LogLevel, logMessage } from '../../utils/logger'

const router = Router()

router.get('/', (req: Request, res: Response) => {
   res.status(200).json({ success: true })
})

router.post('/', (req: Request, res: Response) => {
   // Slack URL verification
   if (req.body && req.body.type === 'url_verification') {
      logMessage(LogLevel.Info, 'Received Slack URL verification request')
      return res.status(200).json({ challenge: req.body.challenge })
   }

   // Slack event handling logic placeholder
   logMessage(LogLevel.Info, 'Received Slack event or message')
   res.status(200).json({ received: true })
})

export default router
