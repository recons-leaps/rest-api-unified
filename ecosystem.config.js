module.exports = {
   apps: [
      {
         name: 'rest-api-stable',
         script: './src/index.ts',
         interpreter: 'ts-node',
         // Add this line to force ts-node to use your tsconfig
         interpreter_args: '--project tsconfig.json',
         watch: true,
         ignore_watch: ['node_modules', 'logs', '.git', 'deploy', '.env'],
         env: {
            NODE_ENV: 'development',
         },
         env_production: {
            NODE_ENV: 'production',
            GOOGLE_API_KEY: 'AIzaSyBfIs4DsY9Tv_mpNS4jyV3BoSuN22cixdI',
            GOOGLE_MODEL: 'gemini-2.5-pro',
            SLACK_BOT_TOKEN:
               'xoxb-8315337717712-9590202905653-1aYuWkAKDHPuS7j40iqiMjcz',
            SLACK_VERIFICATION_TOKEN: 'KpZUd2JRmNCMU4KfHdAOOUPx',
            SLACK_SIGNING_SECRET: '7bcc7e853ede43dc47973654921eca89',
            REST_API_ENVIRONMENT: 'production',
            AI_MODEL: 'google',
            IS_SERVER_PROCESS: true,
         },
      },
   ],
}
