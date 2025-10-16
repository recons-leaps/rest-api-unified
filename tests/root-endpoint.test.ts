import http from 'http'
import { config } from '../src/config/config'
import {
   ensureServerRunning,
   stopTestServer,
} from '../src/testHelpers/serverControl'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const packageJson = require('../package.json')

describe('Root Endpoint', () => {
   it('should return the correct version from package.json', async () => {
      const ok = await ensureServerRunning()
      if (!ok) throw new Error('Failed to start or reach REST API')

      const options = {
         hostname: 'localhost',
         port: config.httpPort,
         path: '/',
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
      expect(json.version).toBe(packageJson.version)
   })

   afterAll(async () => {
      await stopTestServer()
   })
})
