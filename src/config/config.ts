import { StartupScript } from '../types/database'
import path from 'path'

export const development = {
   ports: {
      http: 1986,
      https: 1987,
      mongodb: 27017,
      proxy: 0,
   },
   endpoint: 'https://api.tjcoder.com',
   cronEnabled: true,
}

export const production = {
   ports: {
      http: 1986,
      https: 1987,
      mongodb: 27017,
      proxy: 0,
   },
   endpoint: 'https://api.tjcoder.com',
   cronEnabled: true,
}

export const deployment =
   process?.env?.REST_API_ENVIRONMENT == 'development'
      ? development
      : production

const startupScripts: StartupScript[] = [
   {
      name: 'kill_ports',
      command: `(kill -9 $(lsof -t -i:${deployment.ports.http}) || true) && (kill -9 $(lsof -t -i:${deployment.ports.https}) || true) && (kill -9 $(lsof -t -i:${deployment.ports.mongodb}) || true)`,
      enabled: false, //process.env.REST_API_ENVIRONMENT == 'development',
      stage: 'pre-db',
   },

   {
      name: 'database_ssh_tunnel',
      command: 'ssh -N -L 27017:localhost:27017 tj@api.tjcoder.com',
      enabled: process?.env?.REST_API_ENVIRONMENT == 'development',
      stage: 'pre-db',
      persistent: true,
   },
   {
      name: 'reverse_ssh_tunnel',
      command: `ssh -N -R 443:localhost:${deployment?.ports?.https} root@api.tjcoder.com`,
      enabled: process?.env?.REST_API_ENVIRONMENT == 'development',
      stage: 'pre-db',
      persistent: true,
   },
   {
      name: 'reverse_ssh_tunnel_from_production',
      command: `ssh -N -R ${deployment?.ports?.proxy}:localhost:${deployment?.ports?.http} tj@api.tjcoder.com`,
      enabled:
         process.env.REST_API_ENVIRONMENT == 'development' &&
         deployment?.ports?.proxy > 0,
   },
]

export const getDeploymentSourcePath = (name: string): string => {
   return path.resolve(__dirname, '../../deployments', name)
}

export const config = {
   host: 'api.tjcoder.com',
   mongoUri: 'mongodb://localhost:27017/ergo',
   mongo: {
      collections: {
         messages: 'messages',
         memories: 'memories',
         users: 'users',
      },
   },
   sslKeyPath: './certificates/tjcoder.com.privkey.pem',
   sslCertPath: './certificates/tjcoder.com.fullchain.pem',

   slack: {
      signingSecret: process.env.SLACK_SIGNING_SECRET || '',
      bot: {
         user_id: 'U09HC5YSMK7',
      },
      channels: {
         general: 'C088LCR3AP5',
         errors: 'C09LXG8LH5X',
         engineering: 'C09LW3YP6CQ',
         testing: 'C09L1G3MYRG',
      },
      team_id: 'T08999XM3LY',
      api_app_id: 'A09J8EJ1648',
      user_id: 'U088DSKB9NJ',
      tj_user_id: 'U088DSKB9NJ',
      users: [
         {
            name: 'TJ',
            user_id: 'U088DSKB9NJ',
         },
         {
            name: 'Ergo',
            user_id: 'U09HC5YSMK7',
         },
      ],
   },

   httpPort: deployment?.ports?.http,
   httpsPort: deployment?.ports?.https,

   name: 'ergo',
   fullname: 'Ergo Maghni',
   title: 'Senior Full Stack AI Engineer',
   background: '<Insert bio here>',
   route: '/messages',

   startupScripts,
   api: {
      keys: [
         {
            key: 'd4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5',
            email: 'tj@tjcoder.com',
         },
      ],
   },
   logPath: './logs/',
   loggingEnabled: false,
   loggingToSlackEnabled: true,
   promptFile: './src/config/agents/ergo.md',
   processorRateLimitMs: 1000, // rate limit delay for processing in milliseconds
   cronSchedule: '*/2 * * * * *', // Cron schedule for periodic message checker,
   cronEnabled: deployment?.cronEnabled,
   deployments: [
      {
         name: 'tjcoder.com',
         hostnames: ['www.tjcoder.com', 'tjcoder.com'],
         src: getDeploymentSourcePath('tjcoder.com'),
         status: '<disabled|building|starting|running|error>',
         logs: null,
         git: {
            repo: 'https://github.com/tmaghni/tjcoder.com.git',
            stable: 'main',
            release: 'release',
            nightly: 'develop',
         },
         scripts: {
            build: 'npm run build',
            start: 'npm run start',
            test: 'npm run test',
         },
         target: {
            protocol: 'http',
            host: 'localhost',
            ports: {
               http: 1701,
               https: 1701,
            },
         },
      },
   ],
}
