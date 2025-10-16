import http from 'http'
import { config } from '../src/config/config'
import {
   ensureServerRunning,
   stopTestServer,
} from '../src/testHelpers/serverControl'

describe('Health Check Endpoint', () => {
   it('should return a 200 OK with status OK', async () => {
      // Ensure server is running before making the health request
      const ok = await ensureServerRunning()
      if (!ok) throw new Error('Failed to start or reach REST API')

      const options = {
         hostname: 'localhost',
         port: config.httpPort,
         path: '/health',
         method: 'GET',
      }

      const result = await new Promise<{ statusCode?: number; body: string }>(
         (resolve, reject) => {
            const req = http.request(options, (res) => {
               let data = ''
               res.on('data', (chunk) => {
                  data += chunk
               })
               res.on('end', () =>
                  resolve({ statusCode: res.statusCode, body: data })
               )
            })
            req.on('error', (err) => reject(err))
            req.end()
         }
      )

      const json = JSON.parse(result.body)
      expect(result.statusCode).toBe(200)
      expect(json.status).toBe('OK')
   })

   afterAll(async () => {
      await stopTestServer()
   })
})
