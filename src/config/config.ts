export const config = {
   mongoUri: 'your_mongo_connection_string_here',
   sslKeyPath: './certificates/api.tjcoder.com.privkey.pem',
   sslCertPath: './certificates/api.tjcoder.com.fullchain.pem',
   httpPort: 1986,
   httpsPort: 1987,
   startupScripts: [
      {
         name: 'reverse_ssh_tunnel',
         command: 'ssh -N -R 443:localhost:1987 root@api.tjcoder.com',
      },
   ],
}
