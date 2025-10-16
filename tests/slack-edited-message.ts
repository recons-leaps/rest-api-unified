import http from 'http'
import { config } from '../src/config/config'
import { Message } from '../src/types/database'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const slackEditedMessageTest: Test = {
   name: 'slack-edited-message',
   description: 'Tests handling of an edited Slack message.',
   run: () => {
      return new Promise((resolve) => {
         const editedMessage = {
            type: 'message',
            subtype: 'message_changed',
            channel: config.slack.channels.general,
            ts: '1634234234.000200',
            message: {
               user: config.slack.tj_user_id,
               text: 'Hello, world! (edited)',
               ts: '1634234234.000100',
               thread_ts: '1634234234.000100',
            },
         }

         const postData = JSON.stringify({
            event: editedMessage,
            team_id: 'T12345',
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
                  `Edited message test failed with status code ${res.statusCode}`
               )
               resolve(false)
            }
         })

         req.on('error', (error) => {
            console.error('Error during edited message request:', error)
            resolve(false)
         })

         req.write(postData)
         req.end()
      })
   },
}

export default slackEditedMessageTest
