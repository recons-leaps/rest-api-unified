import http from 'http'
import { config } from '../src/config/config'
// eslint-disable-next-line @typescript-eslint/no-var-requires
const packageJson = require('../package.json')

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const rootEndpointTest: Test = {
   name: 'root-endpoint',
   description:
      'Tests the root endpoint (/) to ensure it returns the correct version.',
   run: () => {
      return new Promise((resolve) => {
         const options = {
            hostname: 'localhost',
            port: config.httpPort,
            path: '/',
            method: 'GET',
         }

         const req = http.request(options, (res) => {
            let data = ''
            res.on('data', (chunk) => {
               data += chunk
            })
            res.on('end', () => {
               try {
                  const json = JSON.parse(data)
                  if (
                     res.statusCode === 200 &&
                     json.version === packageJson.version
                  ) {
                     resolve(true)
                  } else {
                     console.error(
                        `Root endpoint test failed with status ${res.statusCode} and response: ${data}`
                     )
                     resolve(false)
                  }
               } catch (error) {
                  console.error('Error parsing root endpoint response:', error)
                  resolve(false)
               }
            })
         })

         req.on('error', (error) => {
            console.error('Error during root endpoint request:', error)
            resolve(false)
         })

         req.end()
      })
   },
}

export default rootEndpointTest
