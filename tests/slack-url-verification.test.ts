import http from 'http'
import { config } from '../src/config/config'
import {
   startTestServer,
   stopTestServer,
} from '../src/testHelpers/serverControl'

describe('Slack URL Verification', () => {
   beforeAll(async () => {
      const ok = await startTestServer(true)
      if (!ok) throw new Error('Failed to start test server')
   })

   it('should echo back the challenge token', async () => {
      const challenge = 'test_challenge_token'
      const postData = JSON.stringify({ type: 'url_verification', challenge })

      const options = {
         hostname: 'localhost',
         port: config.httpPort,
         path: '/messages/slack',
         method: 'POST',
         headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
         },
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
            req.write(postData)
            req.end()
         }
      )

      const json = JSON.parse(result.body)
      expect(result.statusCode).toBe(200)
      expect(json.challenge).toBe(challenge)
   })

   afterAll(async () => {
      await stopTestServer()
   })
})
