#!/bin/bash
set -e

# Parse command-line arguments
ATTACH_TO_SCREEN=false
for arg in "$@"
do
    if [ "$arg" == "--output" ]
    then
        ATTACH_TO_SCREEN=true
        shift # remove --output from the argument list
    fi
done

# Define remote user and host
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
REMOTE_DIR="/home/tj/rest-api-v2-stable-0.7.9"
REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"

# Source environment variables from .env file
if [ -f .env ]; then
    export $(cat .env | sed 's/#.*//g' | xargs)
fi

echo "--- Starting deployment to ${REMOTE_HOST} ---"

# Ensure local SSH directory and known_hosts are writable by this user so ssh can update known_hosts safely
echo "Checking local ~/.ssh permissions..."
if [ -d "$HOME/.ssh" ]; then
    # make sure current user owns the directory and file
    if [ "$(stat -f %u "$HOME/.ssh")" -ne "$(id -u)" ] || [ -e "$HOME/.ssh/known_hosts" -a "$(stat -f %u "$HOME/.ssh/known_hosts")" -ne "$(id -u)" ]; then
        echo "Fixing ownership of ~/.ssh and known_hosts to $(id -un)" 
        sudo chown -R "$(id -un):$(id -gn)" "$HOME/.ssh" || true
    fi
else
    mkdir -p "$HOME/.ssh"
fi
# Ensure directory has correct permissions so mkstemp can create temp files there
chmod 700 "$HOME/.ssh" || true
touch "$HOME/.ssh/known_hosts" || true
chmod 600 "$HOME/.ssh/known_hosts" || true

# 1. Create remote project directory
echo "1. Creating remote project directory..."
ssh "${REMOTE_TARGET}" "mkdir -p ${REMOTE_DIR}"

# 2. Execute setup on remote
echo "2. Executing setup on remote..."
ssh -t "${REMOTE_TARGET}" sudo bash << 'EOF'
set -e

# Prevent any interactive prompts during package installs
export DEBIAN_FRONTEND=noninteractive

# --- Packet Forwarding Setup using iptables ---

# Stop and disable Apache and Nginx if they exist to prevent conflicts
if command -v apache2 &> /dev/null; then
    echo "Stopping and disabling Apache..."
    systemctl stop apache2
    systemctl disable apache2
fi
if command -v nginx &> /dev/null; then
    echo "Stopping and disabling Nginx..."
    systemctl stop nginx
    systemctl disable nginx
fi

# Kill any process using ports 80 and 443
fuser -k 80/tcp || true
fuser -k 443/tcp || true

# Update package lists
while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 || fuser /var/lib/apt/lists/lock >/dev/null 2>&1 ; do
   echo "Waiting for other package managers to finish..."
   sleep 5
done
apt-get update

# Ensure commonly used utilities are installed so remote can receive rsync, use fuser/lsof, and run screen sessions
echo "Installing rsync, psmisc (provides fuser), lsof, and screen if missing..."
if ! dpkg-query -W -f='${Status}' rsync 2>/dev/null | grep -q "install ok installed"; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y rsync
else
    echo "rsync is already installed."
fi
if ! dpkg-query -W -f='${Status}' psmisc 2>/dev/null | grep -q "install ok installed"; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y psmisc
else
    echo "psmisc is already installed."
fi
if ! dpkg-query -W -f='${Status}' lsof 2>/dev/null | grep -q "install ok installed"; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y lsof
else
    echo "lsof is already installed."
fi
if ! dpkg-query -W -f='${Status}' screen 2>/dev/null | grep -q "install ok installed"; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y screen
else
    echo "screen is already installed."
fi

# Install iptables-persistent to save rules across reboots
if ! dpkg-query -W -f='${Status}' iptables-persistent 2>/dev/null | grep -q "install ok installed"; then
    echo "Installing iptables-persistent..."
    # Use DEBIAN_FRONTEND=noninteractive to prevent it from prompting for user input.
    DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
else
    echo "iptables-persistent is already installed."
fi

# Enable IP forwarding in the kernel
echo "Enabling IP forwarding..."
sysctl -w net.ipv4.ip_forward=1

# Make the IP forwarding setting permanent
if ! grep -qF "net.ipv4.ip_forward=1" /etc/sysctl.conf; then
    echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf
fi

# Flush existing NAT rules to ensure a clean state
echo "Flushing existing NAT rules..."
iptables -t nat -F

# Add NAT rule to redirect incoming HTTP traffic on port 80 to 1986
echo "Adding NAT rule for port 80 -> 1986..."
iptables -t nat -A PREROUTING -p tcp --dport 80 -j REDIRECT --to-port 1986

# Add NAT rule to redirect incoming HTTPS traffic on port 443 to 1987
echo "Adding NAT rule for port 443 -> 1987..."
iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-port 1987

# Add rules to also redirect traffic originating from the server itself (e.g., curl http://localhost)
echo "Adding NAT output rules for local traffic..."
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 80 -j REDIRECT --to-port 1986
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 443 -j REDIRECT --to-port 1987

# Save the new iptables rules so they are loaded on boot
echo "Saving iptables rules..."
netfilter-persistent save

echo "iptables rules configured and saved."

# --- MongoDB Installation ---
# Check for MongoDB and install if not present
if ! command -v mongod &> /dev/null; then
   echo "Installing MongoDB..."
    apt-get install -y gnupg curl
    curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
    # Remove any existing MongoDB sources to avoid conflicts
    rm -f /etc/apt/sources.list.d/mongodb-org-*.list
    echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | tee /etc/apt/sources.list.d/mongodb-org-7.0.list
    apt-get update
    apt-get install -y mongodb-org
fi
systemctl start mongod || (echo "MongoDB daemon could not be started" && exit 1)

# --- Node.js and npm Installation via nvm for tj user ---
echo "Checking for Node.js and npm for tj user..."
# Run as the tj user in a login shell so HOME and environment are correct
sudo -u tj bash -l << 'TJ_EOF'
    set -e
    
    # Source .bashrc to ensure NVM is loaded
    . ~/.bashrc

    if ! command -v npm >/dev/null 2>&1; then
        echo "npm not found. Installing Node.js via nvm for tj user..."
        curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
        # Source nvm again to use it in the same script
        export NVM_DIR="\$HOME/.nvm"
        [ -s "\$NVM_DIR/nvm.sh" ] && \. "\$NVM_DIR/nvm.sh"
        echo "Installing latest LTS Node.js version..."
        nvm install --lts
        nvm use --lts
        nvm alias default "lts/*"
        echo "Node.js and npm installed successfully."
    else
        echo "npm is already installed for tj user."
    fi

    echo "Node version: \$(node -v)"
    echo "npm version: \$(npm -v)"

    # Reinstall commonly used TypeScript CLI tools globally for the tj user
    echo "Reinstalling global TypeScript CLI tools (typescript, ts-node, ts-node-dev, nodemon) for tj user..."
    nvm use --lts || true
    # Uninstall first to prevent ENOTEMPTY errors, || true to ignore errors if they don't exist
    npm uninstall -g typescript ts-node ts-node-dev nodemon || true
    npm install -g typescript ts-node ts-node-dev nodemon --force || true
TJ_EOF

    echo "Creating tj group if it doesn't exist..."
    if ! /usr/bin/getent group tj >/dev/null; then
        /usr/sbin/groupadd tj
    fi
    echo "Changing ownership of /home/tj to tj user..."
    chown -R tj:tj /home/tj
    echo "Creating nvm versions directory if it doesn't exist..."
    sudo -u tj mkdir -p /home/tj/.nvm/versions/node/
    echo "Listing nvm versions to confirm path..."
    sudo -u tj ls -l /home/tj/.nvm/versions/node/
    echo "Setting execute permissions for nvm binaries..."
    sudo -u tj chmod -R +x /home/tj/.nvm/versions/node/*/bin/


# 3. Sync project files
echo "3. Syncing project files..."
rsync -avz --progress --exclude 'node_modules' --exclude '.git' --exclude 'deploy' . "${REMOTE_TARGET}:${REMOTE_DIR}"

# Ensure remote files are owned by the remote user and have sane permissions
echo "Setting ownership and permissions on remote files..."
ssh -t "${REMOTE_TARGET}" "chown -R ${REMOTE_USER}:${REMOTE_USER} ${REMOTE_DIR} && find ${REMOTE_DIR} -type d -exec chmod 755 {} \; && find ${REMOTE_DIR} -type f -exec chmod 644 {} \; || true"
# Restore executable bits for scripts and bin files under scripts/ and node_modules/.bin
ssh -t "${REMOTE_TARGET}" "find ${REMOTE_DIR}/scripts -type f -name '*.sh' -exec chmod +x {} \; || true"
ssh -t "${REMOTE_TARGET}" "if [ -d ${REMOTE_DIR}/node_modules/.bin ]; then find ${REMOTE_DIR}/node_modules/.bin -type f -exec chmod +x {} \; || true; fi"

# 4. Sync environment variables
echo "4. Syncing environment variables to remote ~/.bashrc..."
ssh "${REMOTE_TARGET}" bash -s -- \
   "${SLACK_BOT_TOKEN}" \
   "${SLACK_VERIFICATION_TOKEN}" \
   "${SLACK_SIGNING_SECRET}" \
   "${GOOGLE_API_KEY}" \
   "${GOOGLE_MODEL}" << 'EOF'
set -e
BASHRC_FILE="$HOME/.bashrc"

# Arguments passed from the local script
SLACK_BOT_TOKEN_VAL="$1"
SLACK_VERIFICATION_TOKEN_VAL="$2"
SLACK_SIGNING_SECRET_VAL="$3"
GOOGLE_API_KEY_VAL="$4"
GOOGLE_MODEL_VAL="$5"

# Function to update or add a variable to .bashrc
update_or_add_var() {
   local var_name="$1"
   local var_value="$2"

   # Skip if the local environment variable was not set
   if [ -z "$var_value" ]; then
      echo "Skipping ${var_name}: No value provided."
      return
   fi

   local export_line="export ${var_name}=\"${var_value}\""

   # Check if the variable is already in .bashrc and update it, otherwise append it
   if grep -q "^export ${var_name}=" "${BASHRC_FILE}"; then
      echo "Updating ${var_name} in ${BASHRC_FILE}..."
      # Use a different delimiter for sed to handle special characters in the value
      sed -i "s|^export ${var_name}=.*|${export_line}|" "${BASHRC_FILE}"
   else
      echo "Adding ${var_name} to ${BASHRC_FILE}..."
      echo "${export_line}" >> "${BASHRC_FILE}"
   fi
}

update_or_add_var 'SLACK_BOT_TOKEN' "$SLACK_BOT_TOKEN_VAL"
update_or_add_var 'SLACK_VERIFICATION_TOKEN' "$SLACK_VERIFICATION_TOKEN_VAL"
update_or_add_var 'SLACK_SIGNING_SECRET' "$SLACK_SIGNING_SECRET_VAL"
update_or_add_var 'GOOGLE_API_KEY' "$GOOGLE_API_KEY_VAL"
update_or_add_var 'GOOGLE_MODEL' "$GOOGLE_MODEL_VAL"
update_or_add_var 'API_PROVIDER' 'google'

echo "Sourcing ${BASHRC_FILE} to apply changes..."
source "${BASHRC_FILE}"
EOF

# 5. Install npm dependencies
echo "5. Installing npm dependencies on remote..."
ssh "${REMOTE_TARGET}" "
    cd ${REMOTE_DIR}
    source ~/.nvm/nvm.sh
    source ~/.bashrc
    npm install
"


# 6. Start and verify application is running
echo "6. Starting and verifying application status..."
# Poll the application endpoint until it returns a 200 status or times out
MAX_RETRIES=12
RETRY_INTERVAL=5
APP_READY=false

echo "Starting application using start_dev.sh..."
ssh "${REMOTE_TARGET}" "source ~/.nvm/nvm.sh && source ~/.bashrc && ${REMOTE_DIR}/scripts/start_dev.sh"

echo "Waiting for application to become available on http://localhost:1986..."

for (( i=1; i<=MAX_RETRIES; i++ )); do
   echo "Attempt ${i}/${MAX_RETRIES}..."

   # Use curl on the remote machine to check if the application is responding.
   # -s for silent, -f to fail on server errors (4xx, 5xx), --head for a lightweight request.
   if ssh "${REMOTE_TARGET}" "curl -s --head -f http://localhost:1986" >/dev/null 2>&1; then
      echo "Application is up and running."
      APP_READY=true
      break
   fi

   if [ "$i" -lt "$MAX_RETRIES" ]; then
      echo "Application not ready yet. Retrying in ${RETRY_INTERVAL} seconds..."
      sleep "${RETRY_INTERVAL}"
   fi
done


if [ "$APP_READY" = false ]; then
   echo "Error: Application failed to start or respond with 200 OK after multiple attempts."
   echo "Displaying last 20 lines of the application log:"
   ssh "${REMOTE_TARGET}" "tail -n 20 ${REMOTE_DIR}/app.log"
   exit 1
fi

echo "Verifying iptables port forwarding to the application..."
# We use curl to test the HTTPS endpoint via Nginx.
# -k is necessary because the certificate for api.tjcoder.com won't match the hostname 'localhost'.
# --head is used for a lightweight request.
# -f ensures that curl returns an error if the server responds with a 4xx or 5xx status.
ssh "${REMOTE_TARGET}" "curl -f -k --head https://localhost"

echo "--- Deployment finished successfully! ---"

# Attach to the screen session if --output flag was used
if [ "$ATTACH_TO_SCREEN" = true ]; then
    echo "--- Attaching to remote screen session ---"
    # Use -t to allocate a pseudo-terminal for the interactive screen session
    ssh -t "${REMOTE_TARGET}" "screen -r rest-api-v2"
fi
