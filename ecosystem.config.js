module.exports = {
   apps: [
      {
         name: 'rest-api-stable', // Matches PM2_APP_NAME from deploy.v2.sh
         script: './src/index.ts',
         interpreter: 'ts-node',
         watch: true,
         ignore_watch: ['node_modules', 'logs', '.git', 'deploy', '.env'], // Exclude .env from watch to avoid unnecessary restarts if only env changes
         // Since dotenv.config() is called in src/index.ts, it will automatically load
         // the .env file from the application's root directory when ts-node executes the script.
         // You can define additional environment variables here if needed,
         // but for loading the .env file, the application's code handles it.
         env: {
            NODE_ENV: 'development',
            // Add any other default environment variables here
         },
         env_production: {
            NODE_ENV: 'production',
            // Add any production-specific environment variables here
            // These will override 'env' variables when starting with --env production
         },
      },
   ],
}
