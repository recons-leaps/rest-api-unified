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
         },
      },
   ],
}
