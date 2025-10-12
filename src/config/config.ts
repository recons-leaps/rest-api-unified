export const config = {
   host: 'api.tjcoder.com',
   name: 'ergo',
   fullname: 'Ergo Maghni',
   title: 'Senior Full Stack AI Engineer',
   background: '<Insert bio here>',
   route: '/messages',
   mongoUri: 'mongodb://localhost:27017/ergo',
   sslKeyPath: './certificates/api.tjcoder.com.privkey.pem',
   sslCertPath: './certificates/api.tjcoder.com.fullchain.pem',
   httpPort: 1986,
   httpsPort: 1987,

   startupScripts: [
      {
         name: 'reverse_ssh_tunnel',
         command: 'ssh -N -R 443:localhost:1987 root@api.tjcoder.com',
         enabled: process.env.REST_API_ENVIRONMENT == 'development',
      },
      {
         name: 'database_ssh_tunnel',
         command: 'ssh -N -L 27017:localhost:27017 tj@api.tjcoder.com',
         enabled: process.env.REST_API_ENVIRONMENT == 'development',
      },
   ],
   slack: {
      bot: {
         user_id: 'U09HC5YSMK7',
      },
      channels: {
         general: 'C088LCR3AP5',
      },
      team_id: 'T08999XM3LY',
      api_app_id: 'A09J8EJ1648',
      user_id: 'U088DSKB9NJ',
      tj_user_id: 'U088DSKB9NJ',
   },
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
   promptFile: './src/config/agents/ergo.md',
   processorRateLimitMs: 1000, // rate limit delay for processing in milliseconds
   cronSchedule: '*/1 * * * * *', // Cron schedule for periodic message checker,
}
