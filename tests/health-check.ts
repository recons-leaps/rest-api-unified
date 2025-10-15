import http from 'http'
import { config } from '../src/config/config'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const healthCheckTest: Test = {
   name: 'health-check',
   description: 'Tests the /health endpoint to ensure the server is running.',
   run: () => {
      return new Promise((resolve) => {
         const options = {
            hostname: 'localhost',
            port: config.httpPort,
            path: '/health',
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
                  if (res.statusCode === 200 && json.status === 'OK') {
                     resolve(true)
                  } else {
                     console.error(
                        `Health check failed with status ${res.statusCode} and response: ${data}`
                     )
                     resolve(false)
                  }
               } catch (error) {
                  console.error('Error parsing health check response:', error)
                  resolve(false)
               }
            })
         })

         req.on('error', (error) => {
            console.error('Error during health check request:', error)
            resolve(false)
         })

         req.end()
      })
   },
}

export default healthCheckTest
