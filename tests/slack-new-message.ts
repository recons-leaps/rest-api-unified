import http from 'http'
import { config } from '../src/config/config'
import { Message } from '../src/types/database'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const slackNewMessageTest: Test = {
   name: 'slack-new-message',
   description: 'Tests handling of a new Slack message.',
   run: () => {
      return new Promise((resolve) => {
         const testMessage = {
            type: 'message',
            channel: config.slack.channels.general,
            user: config.slack.tj_user_id,
            text: 'Hello, world!',
            ts: '1634234234.000100',
            client_msg_id: 'test-message-id',
         }

         const postData = JSON.stringify({
            event: testMessage,
            team_id: 'T1235',
         })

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

         const req = http.request(options, (res) => {
            if (res.statusCode !== 200) {
               console.error(
                  `New message test failed with status code ${res.statusCode}`
               )
               resolve(false)
            }
         })

         req.on('error', (error) => {
            console.error('Error during new message request:', error)
            resolve(false)
         })

         req.write(postData)
         req.end()
      })
   },
}

export default slackNewMessageTest
