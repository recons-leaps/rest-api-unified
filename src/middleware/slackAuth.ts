import { Request, Response, NextFunction } from 'express'
import crypto from 'crypto'
import { config } from '../config/config'
import { LogLevel, logMessage } from '../utils/logger'

const verifySlackSignature = (
   req: Request,
   res: Response,
   next: NextFunction
) => {
   const slackSigningSecret = config.slack.signingSecret
   if (!slackSigningSecret) {
      logMessage(LogLevel.Error, 'Slack signing secret is not configured.')
      return res.status(500).send('Slack signing secret is not configured.')
   }

   const signature = req.headers['x-slack-signature'] as string
   const timestamp = req.headers['x-slack-request-timestamp'] as string
   const rawBody = (req as any).rawBody // Assuming rawBody is available from a body-parser configuration

   if (!signature || !timestamp || !rawBody) {
      logMessage(
         LogLevel.Warn,
         'Missing Slack signature, timestamp, or raw body.'
      )
      return res
         .status(400)
         .send('Missing Slack signature, timestamp, or raw body.')
   }

   const time = Math.floor(new Date().getTime() / 1000)
   if (Math.abs(time - parseInt(timestamp)) > 300) {
      // Request is older than 5 minutes
      logMessage(LogLevel.Warn, 'Slack request timestamp is too old.')
      return res.status(400).send('Slack request timestamp is too old.')
   }

   const sigBasestring = 'v0:' + timestamp + ':' + rawBody
   const mySignature =
      'v0=' +
      crypto
         .createHmac('sha256', slackSigningSecret)
         .update(sigBasestring)
         .digest('hex')

   if (
      crypto.timingSafeEqual(Buffer.from(mySignature), Buffer.from(signature))
   ) {
      next()
   } else {
      logMessage(LogLevel.Error, 'Slack signature verification failed.')
      return res.status(403).send('Slack signature verification failed.')
   }
}

export default verifySlackSignature
