import os from 'os'
import { config } from '../config/config'

export function getBaseUrl(req?: any): string {
   if (config.host) {
      return `https://${config.host}`
   }

   if (process.env.BASE_URL) {
      return process.env.BASE_URL
   }

   if (req) {
      return `${req.protocol}://${req.get('host')}`
   }

   const port = process.env.PORT || 3000
   // Get local IP address
   const interfaces = os.networkInterfaces()
   let ipAddress = 'localhost'
   for (const devName in interfaces) {
      const iface = interfaces[devName]
      if (iface) {
         for (let i = 0; i < iface.length; i++) {
            const alias = iface[i]
            if (
               alias.family === 'IPv4' &&
               alias.address !== '127.0.0.1' &&
               !alias.internal
            ) {
               ipAddress = alias.address
               break
            }
         }
      }
   }

   return `http://${ipAddress}:${port}`
}
