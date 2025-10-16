Please ensure this document remains up to date and reflects the currently implemented version of the `deploy.sh` script houesed in this directory.

Summary of deployment script stages:

1. Setup variables

   -  REMOTE_USER="tj"
   -  REMOTE_HOST="api.tjcoder.com"
   -  REMOTE_DIR="/home/tj/rest-api-v2-stable-0.7.9"
   -  REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"

2. Create remote project directory

   -  ssh "${REMOTE_TARGET}" "mkdir -p ${REMOTE_DIR}"

3. Remote setup (runs sudo bash on remote)

   -  Stop/disable Apache and Nginx if present
   -  Kill processes on ports 80 and 443 (fuser -k)
   -  apt-get update; install iptables-persistent (noninteractive) if missing
   -  Enable IP forwarding: sysctl -w net.ipv4.ip_forward=1 and persist in /etc/sysctl.conf
   -  iptables NAT rules:
      -  PREROUTING tcp dport 80 -> REDIRECT to port 1986
      -  PREROUTING tcp dport 443 -> REDIRECT to port 1987
      -  OUTPUT local redirects for 127.0.0.1 ports 80/443 -> 1986/1987
   -  Save rules: netfilter-persistent save
   -  Install MongoDB (mongodb-org 7.0 repository for Ubuntu jammy) if mongod missing; start mongod
   -  Install Node.js/npm for user tj via nvm (install script v0.39.7) and set default to LTS
   -  Print node/npm versions

4. Sync project files

   -  rsync -avz --progress --exclude 'node_modules' --exclude '.git' --exclude 'deploy' . "${REMOTE_TARGET}:${REMOTE_DIR}"

5. Sync environment variables into remote ~/.bashrc

   -  Variables passed: SLACK_BOT_TOKEN, GOOGLE_API_KEY, GOOGLE_MODEL
   -  Adds/updates exports and sets API_PROVIDER='google'
   -  Sources ~/.bashrc

6. Install npm dependencies on remote

   -  ssh to remote: cd ${REMOTE_DIR}; source ~/.nvm/nvm.sh; source ~/.bashrc; npm install

7. Start and verify application

   -  Starts app via: source ~/.nvm/nvm.sh && source ~/.bashrc && ${REMOTE_DIR}/scripts/start_dev.sh
   -  Polls http://localhost:1986 up to MAX_RETRIES=12 with RETRY_INTERVAL=5s (curl -s --head -f)
   -  On failure, prints last 20 lines of ${REMOTE_DIR}/app.log and exits nonzero

8. Verify port forwarding / HTTPS endpoint
   -  Runs: ssh "${REMOTE_TARGET}" "curl -f -k --head https://localhost"
   -  Note: HTTPS test uses -k to ignore cert hostname mismatch

Key ports and mappings

-  Public HTTP 80 -> local app port 1986
-  Public HTTPS 443 -> local app port 1987
-  Application local check endpoint: http://localhost:1986

Other notable commands/config

-  sysctl net.ipv4.ip_forward=1 (persisted)
-  iptables rules saved via netfilter-persistent
-  MongoDB repo: deb ... jammy/mongodb-org/7.0 multiverse
-  nvm installer: https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh
-  Rsync excludes: node_modules, .git, deploy
