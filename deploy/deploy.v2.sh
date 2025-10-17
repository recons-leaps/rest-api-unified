#!/bin/bash
set -e

# --- Configuration ---
# Define color codes for easy parsing of the readout
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Remote server details
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
REMOTE_DIR="/home/tj/rest-api-stable"
REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"
PM2_APP_NAME="rest-api-stable"

# Array of local environment variables to sync to the remote server's .bashrc
# Add any other variables you need to this list.
ENV_VARS_TO_SYNC=(
    "SLACK_BOT_TOKEN"
    "SLACK_VERIFICATION_TOKEN"
    "SLACK_SIGNING_SECRET"
    "GOOGLE_API_KEY"
    "GOOGLE_MODEL"
    "AI_PROVIDER"
)

# --- Local Preparations ---

# Source environment variables from a local .env file if it exists
if [ -f .env ]; then
    echo -e "${BLUE}INFO:${NC} Sourcing environment variables from local .env file..."
    export $(cat .env | sed 's/#.*//g' | xargs)
fi

echo -e "${GREEN}--- Starting deployment to ${REMOTE_HOST} ---${NC}"

# Ensure local SSH directory and known_hosts are writable to avoid permission issues
echo -e "${BLUE}INFO:${NC} Checking local ~/.ssh permissions..."
if [ -d "$HOME/.ssh" ]; then
    if [ "$(stat -f %u "$HOME/.ssh")" -ne "$(id -u)" ] || { [ -e "$HOME/.ssh/known_hosts" ] && [ "$(stat -f %u "$HOME/.ssh/known_hosts")" -ne "$(id -u)" ]; }; then
        echo -e "${YELLOW}WARN:${NC} Fixing ownership of ~/.ssh and known_hosts to $(id -un)..."
        sudo chown -R "$(id -un):$(id -gn)" "$HOME/.ssh" || true
    fi
else
    mkdir -p "$HOME/.ssh"
fi
chmod 700 "$HOME/.ssh" || true
touch "$HOME/.ssh/known_hosts" || true
chmod 600 "$HOME/.ssh/known_hosts" || true

# --- Remote Operations ---

# 1. Create remote project directory
echo -e "${GREEN}1. Creating remote project directory...${NC}"
ssh "${REMOTE_TARGET}" "mkdir -p ${REMOTE_DIR}"

# 2. Execute setup script on the remote server
echo -e "${GREEN}2. Executing setup on remote server...${NC}"
ssh -t "${REMOTE_TARGET}" sudo bash << 'EOF'
set -e

# Define color codes for remote script
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}INFO:${NC} Setting DEBIAN_FRONTEND to noninteractive to prevent prompts."
export DEBIAN_FRONTEND=noninteractive

# --- System Update and Core Utilities ---
echo -e "${BLUE}INFO:${NC} Updating package lists..."
while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 || fuser /var/lib/apt/lists/lock >/dev/null 2>&1 ; do
   echo -e "${YELLOW}WARN:${NC} Waiting for other package managers to finish..."
   sleep 5
done
apt-get update

echo -e "${BLUE}INFO:${NC} Installing core utilities (rsync, psmisc, lsof, curl, gnupg)..."
apt-get install -y rsync psmisc lsof curl gnupg

# --- iptables Port Forwarding ---
echo -e "${GREEN}--- Configuring iptables Port Forwarding ---${NC}"
if ! dpkg-query -W -f='${Status}' iptables-persistent 2>/dev/null | grep -q "install ok installed"; then
    echo -e "${BLUE}INFO:${NC} Installing iptables-persistent..."
    apt-get install -y iptables-persistent
else
    echo -e "${BLUE}INFO:${NC} iptables-persistent is already installed."
fi

echo -e "${BLUE}INFO:${NC} Enabling IP forwarding..."
sysctl -w net.ipv4.ip_forward=1
if ! grep -qF "net.ipv4.ip_forward=1" /etc/sysctl.conf; then
    echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf
fi

echo -e "${BLUE}INFO:${NC} Flushing existing NAT rules and setting up new ones..."
iptables -t nat -F
iptables -t nat -A PREROUTING -p tcp --dport 80 -j REDIRECT --to-port 1986
iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-port 1987
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 80 -j REDIRECT --to-port 1986
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 443 -j REDIRECT --to-port 1987

echo -e "${BLUE}INFO:${NC} Saving iptables rules..."
netfilter-persistent save
echo -e "${GREEN}iptables rules configured and saved.${NC}"

# --- MongoDB Installation ---
echo -e "${GREEN}--- Checking and Installing MongoDB ---${NC}"
if ! command -v mongod &> /dev/null; then
   echo -e "${BLUE}INFO:${NC} MongoDB not found. Installing..."
    curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
    rm -f /etc/apt/sources.list.d/mongodb-org-*.list
    echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | tee /etc/apt/sources.list.d/mongodb-org-7.0.list
    apt-get update
    apt-get install -y mongodb-org
else
    echo -e "${BLUE}INFO:${NC} MongoDB is already installed."
fi
systemctl start mongod
systemctl enable mongod

# --- Node.js, npm, and PM2 Installation ---
echo -e "${GREEN}--- Checking and Installing Node.js, npm, and PM2 ---${NC}"
if ! command -v node &> /dev/null; then
    echo -e "${BLUE}INFO:${NC} Node.js not found. Installing..."
    apt-get install -y nodejs npm
else
    echo -e "${BLUE}INFO:${NC} Node.js is already installed."
fi

echo -e "${BLUE}INFO:${NC} Node version: $(node -v)"
echo -e "${BLUE}INFO:${NC} npm version: $(npm -v)"

echo -e "${BLUE}INFO:${NC} Installing/updating global npm packages (pm2, typescript, ts-node)..."
npm install -g pm2 typescript ts-node ts-node-dev nodemon

echo -e "${GREEN}Remote setup complete.${NC}"
EOF

# 3. Sync project files to remote
echo -e "${GREEN}3. Syncing project files...${NC}"
rsync -avz --progress --exclude 'node_modules' --exclude '.git' --exclude 'deploy' . "${REMOTE_TARGET}:${REMOTE_DIR}"

# Set correct ownership and permissions on remote files
echo -e "${BLUE}INFO:${NC} Setting ownership and permissions on remote files..."
ssh -t "${REMOTE_TARGET}" "sudo chown -R ${REMOTE_USER}:${REMOTE_USER} ${REMOTE_DIR} && find ${REMOTE_DIR} -type d -exec chmod 755 {} \; && find ${REMOTE_DIR} -type f -exec chmod 644 {} \; || true"
ssh -t "${REMOTE_TARGET}" "find ${REMOTE_DIR}/scripts -type f -name '*.sh' -exec chmod +x {} \; || true"

# 4. Sync environment variables
echo -e "${GREEN}4. Syncing environment variables...${NC}"
# Prepare the arguments for the remote script
ENV_VAR_ARGS=""
for var_name in "${ENV_VARS_TO_SYNC[@]}"; do
    # Get the value of the variable. Use ${!var_name} for indirect reference.
    var_value="${!var_name}"
    # Pass the variable name and value as a single argument "NAME=VALUE"
    ENV_VAR_ARGS+=" '${var_name}=${var_value}'"
done

# The remote script will parse these arguments
ssh "${REMOTE_TARGET}" "bash -s ${ENV_VAR_ARGS}" << 'EOF'
set -e
BASHRC_FILE="$HOME/.bashrc"

# Function to update or add a variable to .bashrc
update_or_add_var() {
   local var_name="$1"
   local var_value="$2"

   if [ -z "$var_value" ]; then
      echo "Skipping ${var_name}: No value provided."
      return
   fi

   local export_line="export ${var_name}=\"${var_value}\""
   if grep -q "^export ${var_name}=" "${BASHRC_FILE}"; then
      echo "Updating ${var_name} in ${BASHRC_FILE}..."
      sed -i "s|^export ${var_name}=.*|${export_line}|" "${BASHRC_FILE}"
   else
      echo "Adding ${var_name} to ${BASHRC_FILE}..."
      echo "${export_line}" >> "${BASHRC_FILE}"
   fi
}

# Loop through all arguments passed to the script
for arg in "$@"; do
    # Split the argument by the first '='
    var_name="${arg%%=*}"
    var_value="${arg#*=}"
    update_or_add_var "$var_name" "$var_value"
done

echo "Sourcing ${BASHRC_FILE} to apply changes for this session..."
source "${BASHRC_FILE}"
EOF

# 5. Install npm dependencies and build project on remote
echo -e "${GREEN}5. Installing npm dependencies and building project on remote...${NC}"
ssh "${REMOTE_TARGET}" "
    cd ${REMOTE_DIR}
    source ~/.bashrc
    npm install
    npm run build
"

# 6. Start or restart the application with PM2
echo -e "${GREEN}6. Starting/restarting application with PM2...${NC}"
ssh "${REMOTE_TARGET}" "
    cd ${REMOTE_DIR}
    source ~/.bashrc
    # Delete the old pm2 process and start a new one to ensure the correct start command is used.
    pm2 delete ${PM2_APP_NAME} || true
    pm2 start dist/index.js --name ${PM2_APP_NAME}
    pm2 save
"

# 7. Verify application is running
echo -e "${GREEN}7. Verifying application status...${NC}"
MAX_RETRIES=12
RETRY_INTERVAL=5
APP_READY=false

echo -e "${BLUE}INFO:${NC} Waiting for application to become available on http://localhost:1986..."
for (( i=1; i<=MAX_RETRIES; i++ )); do
   echo "Attempt ${i}/${MAX_RETRIES}..."
   if ssh "${REMOTE_TARGET}" "curl -s --head -f http://localhost:1986" >/dev/null 2>&1; then
      echo -e "${GREEN}Application is up and running.${NC}"
      APP_READY=true
      break
   fi
   if [ "$i" -lt "$MAX_RETRIES" ]; then
      echo -e "${YELLOW}WARN:${NC} Application not ready yet. Retrying in ${RETRY_INTERVAL} seconds..."
      sleep "${RETRY_INTERVAL}"
   fi
done

if [ "$APP_READY" = false ]; then
   echo -e "${RED}ERROR: Application failed to start or respond correctly.${NC}"
   echo -e "${BLUE}INFO:${NC} Displaying last 20 lines of PM2 logs for ${PM2_APP_NAME}:"
   ssh "${REMOTE_TARGET}" "pm2 logs ${PM2_APP_NAME} --lines 20 --nostream"
   exit 1
fi

echo -e "${GREEN}--- Deployment to ${REMOTE_HOST} finished successfully! ---${NC}"
echo -e "${BLUE}INFO:${NC} You can monitor the application with: ssh ${REMOTE_TARGET} 'pm2 monit'"
