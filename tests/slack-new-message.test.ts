import http from 'http'
import { config } from '../src/config/config'
import {
   startTestServer,
   stopTestServer,
} from '../src/testHelpers/serverControl'

// Use the test mock for data.saveMessage via global hook
const { setMockSaveMessage } = require('./__mocks__/data')

// increase timeout for this test file
jest.setTimeout(10000)

// no global mock preinstalled; tests will set __SAVE_MESSAGE_MOCK__ per-case

describe('Slack New Message', () => {
   beforeAll(async () => {
      const ok = await startTestServer(true)
      if (!ok) throw new Error('Failed to start test server')
   })

   it('should process and call saveMessage with correct payload', async () => {
      const testMessage = {
         type: 'message',
         channel: config.slack.channels.general,
         user: config.slack.tj_user_id,
         text: 'Hello, world!',
         ts: '1634234234.000100',
         client_msg_id: 'test-message-id',
      }

      const postData = JSON.stringify({ event: testMessage, team_id: 'T12345' })

      let savedResolve: () => void
      let savedReject: (err: any) => void
      const savedPromise = new Promise<void>((resolve, reject) => {
         savedResolve = resolve
         savedReject = reject
      })

      // Install a per-test global mock that will be called by the test server
      ;(global as any).__SAVE_MESSAGE_MOCK__ = async (message: any) => {
         try {
            if (
               message.id === testMessage.client_msg_id &&
               message.content === testMessage.text &&
               message.sender.slack === testMessage.user
            ) {
               savedResolve()
               return Promise.resolve()
            }
            const err = new Error('Message payload mismatch')
            savedReject(err)
            return Promise.reject(err)
         } catch (err) {
            savedReject(err)
            return Promise.reject(err)
         }
      }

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

      const result = await new Promise<{ statusCode?: number }>(
         (resolve, reject) => {
            const req = http.request(options, (res) => {
               resolve({ statusCode: res.statusCode })
            })
            req.on('error', (err) => reject(err))
            req.write(postData)
            req.end()
         }
      )

      expect(result.statusCode).toBe(200)
      // Wait for mock save to be invoked
      await savedPromise
   })

   afterAll(async () => {
      delete (global as any).__SAVE_MESSAGE_MOCK__
      await stopTestServer()
   })
})
