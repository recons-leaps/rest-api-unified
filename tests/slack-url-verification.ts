import http from 'http'
import { config } from '../src/config/config'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const slackUrlVerificationTest: Test = {
   name: 'slack-url-verification',
   description: 'Tests the Slack URL verification endpoint.',
   run: () => {
      return new Promise((resolve) => {
         const challenge = 'test_challenge_token'
         const postData = JSON.stringify({
            type: 'url_verification',
            challenge: challenge,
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
            let data = ''
            res.on('data', (chunk) => {
               data += chunk
            })
            res.on('end', () => {
               try {
                  const json = JSON.parse(data)
                  if (res.statusCode === 200 && json.challenge === challenge) {
                     resolve(true)
                  } else {
                     console.error(
                        `Slack URL verification test failed with status ${res.statusCode} and response: ${data}`
                     )
                     resolve(false)
                  }
               } catch (error) {
                  console.error(
                     'Error parsing Slack URL verification response:',
                     error
                  )
                  resolve(false)
               }
            })
         })

         req.on('error', (error) => {
            console.error('Error during Slack URL verification request:', error)
            resolve(false)
         })

         req.write(postData)
         req.end()
      })
   },
}

export default slackUrlVerificationTest
