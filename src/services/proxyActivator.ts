import axios, { isAxiosError } from 'axios'
import { config, deployment } from '../config/config'
import { logMessage, LogLevel } from '../utils/logger'
import { dispatchMessage } from '../utils/dispatcher'
import { Message } from '../types/database'

class ProxyActivatorService {
   private isProxyConfigured = false

   public async activate() {
      const tunnelConfig = config.startupScripts.find(
         (s) => s.name === 'reverse_ssh_tunnel_from_production'
      )

      if (
         process.env.REST_API_ENVIRONMENT !== 'development' ||
         !tunnelConfig?.enabled ||
         !(deployment?.ports?.proxy > 0)
      ) {
         logMessage(
            LogLevel.Info,
            'Proxy activation skipped: Not in development environment, tunnel not enabled, or proxy port not configured.'
         )
         return
      }

      const apiKey = config.api.keys[0]?.key
      if (!apiKey) {
         logMessage(
            LogLevel.Error,
            'Proxy activation failed: No API key found in config.'
         )
         return
      }

      const params = {
         host: 'localhost',
         port: deployment?.ports?.proxy, // The remote port from the SSH tunnel command
         enabled: true,
         apiKey: apiKey,
      }

      try {
         logMessage(
            LogLevel.Info,
            `Activating remote development proxy to ${params.host}:${params.port}...`
         )
         const response = await axios.post(
            `${deployment?.endpoint}/configure/proxy`,
            null,
            { params }
         )
         logMessage(
            LogLevel.Info,
            'Remote proxy activated successfully:',
            response.data.message
         )
         this.isProxyConfigured = true

         const slackMessage: Message = {
            sender: { type: 'system' },
            recipients: [],
            role: 'assistant',
            content: `*Development Proxy Enabled*\nTraffic from \`${deployment?.endpoint}\` is now being tunneled to \`${deployment.ports.proxy}:localhost:${deployment.ports.http}\`.`,
            timestamp: new Date(),
            platform: 'slack',
            processedBy: ['system'],
            metadata: {},
            platformData: { channel: config.slack.channels.general },
            rawEvent: {},
            channelId: config?.slack?.channels?.general,
         }
         await dispatchMessage({ message: slackMessage })
         logMessage(
            LogLevel.Info,
            'Sent Slack notification for proxy activation.'
         )
      } catch (error) {
         if (isAxiosError(error)) {
            const errorMessage = error.response
               ? JSON.stringify(error.response.data)
               : error.message
            logMessage(
               LogLevel.Error,
               'Failed to activate remote proxy:',
               errorMessage
            )
         } else {
            logMessage(
               LogLevel.Error,
               'Failed to activate remote proxy:',
               error
            )
         }
      }
   }

   public isProxyActive(): boolean {
      return this.isProxyConfigured
   }

   public async deactivate() {
      if (!this.isProxyConfigured) {
         return // Don't try to deactivate if it was never activated
      }

      const apiKey = config.api.keys[0]?.key
      if (!apiKey) {
         // No need to log here, as it would have been logged on activation failure
         return
      }

      const params = {
         enabled: false,
         apiKey: apiKey,
      }

      try {
         logMessage(LogLevel.Info, 'Deactivating remote development proxy...')
         await axios.post(`${deployment?.endpoint}/configure/proxy`, null, {
            params,
         })
         logMessage(LogLevel.Info, 'Remote proxy deactivated successfully.')
         this.isProxyConfigured = false
      } catch (error) {
         if (isAxiosError(error)) {
            const errorMessage = error.response
               ? JSON.stringify(error.response.data)
               : error.message
            logMessage(
               LogLevel.Error,
               'Failed to deactivate remote proxy:',
               errorMessage
            )
         } else {
            logMessage(
               LogLevel.Error,
               'Failed to deactivate remote proxy:',
               error
            )
         }
      }
   }
}

export const proxyActivatorService = new ProxyActivatorService()
