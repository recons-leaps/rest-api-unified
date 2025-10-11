#!/bin/bash
set -e

# --- Nginx & SSL Configuration ---
# Stop and disable Apache if it exists
if command -v apache2 &> /dev/null; then
    echo "Stopping and disabling Apache..."
    sudo systemctl stop apache2
    sudo systemctl disable apache2
fi

# Kill any process using ports 80 and 443
sudo fuser -k 80/tcp || true
sudo fuser -k 443/tcp || true

# Update package lists
sudo apt-get update

# Install Nginx if not already installed
if ! command -v nginx &> /dev/null; then
    echo "Installing Nginx..."
    sudo apt-get install -y nginx
fi

# Create SSL directory and copy certificates
sudo mkdir -p /etc/nginx/ssl
sudo cp -r /tmp/certificates/* /etc/nginx/ssl/
sudo chown -R root:root /etc/nginx/ssl
sudo chmod -R 600 /etc/nginx/ssl

# Nginx configuration
NGINX_CONF="/etc/nginx/sites-available/default"
echo "Configuring Nginx..."
sudo tee "${NGINX_CONF}" > /dev/null <<EOF
server {
    listen 80;
    server_name api.tjcoder.com;
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl;
    server_name api.tjcoder.com;

    ssl_certificate /etc/nginx/ssl/api.tjcoder.com.fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/api.tjcoder.com.privkey.pem;

    location / {
        proxy_pass http://localhost:1987;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

# Test Nginx configuration and restart
sudo nginx -t
sudo systemctl restart nginx || (sudo systemctl status nginx && exit 1)

# --- MongoDB Installation ---
# Check for MongoDB and install if not present
if ! command -v mongod &> /dev/null; then
   echo "Installing MongoDB..."
    sudo apt-get install -y gnupg curl
    curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | sudo gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
    # Remove any existing MongoDB sources to avoid conflicts
    sudo rm -f /etc/apt/sources.list.d/mongodb-org-*.list
    echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list
    sudo apt-get update
    sudo apt-get install -y mongodb-org
fi

# --- Node.js and npm Installation via nvm for tj user ---
echo "Checking for Node.js and npm for tj user..."
sudo -u tj bash -c '
    export NVM_DIR="$HOME/.nvm"
    if [ -s "$NVM_DIR/nvm.sh" ]; then
        . "$NVM_DIR/nvm.sh"
    fi

    if ! command -v npm &> /dev/null; then
        echo "npm not found. Installing Node.js via nvm for tj user..."
        curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
        
        # Source nvm again to use it in the same script
        . "$NVM_DIR/nvm.sh"
        
        echo "Installing latest LTS Node.js version..."
        nvm install --lts
        nvm use --lts
        nvm alias default "lts/*"
        echo "Node.js and npm installed successfully."
    else
        echo "npm is already installed for tj user."
    fi
    
    echo "Node version: $(node -v)"
    echo "npm version: $(npm -v)"
'


# --- Application Setup & Start ---
APP_DIR="$1"

if [ -z "$APP_DIR" ]; then
   echo "Error: Application directory not provided as an argument." >&2
   exit 1
fi

if [ ! -d "$APP_DIR" ]; then
   echo "Error: Application directory '$APP_DIR' not found." >&2
   exit 1
fi

echo "--- Application Setup in ${APP_DIR} ---"

# Kill any process using port 1986 and 1987
echo "Stopping any processes on ports 1986 and 1987..."
sudo fuser -k 1986/tcp || true
sudo fuser -k 1987/tcp || true

# Run npm install and start the app.
# This requires sourcing nvm in a subshell as the script is run with sudo
# and nvm is installed for the root user.
echo "Installing npm dependencies..."
bash -c '
   export NVM_DIR="/root/.nvm"
   [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
   cd "'"$APP_DIR"'"
   npm install
'

echo "Starting the application..."
bash -c '
   export NVM_DIR="/root/.nvm"
   [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
   cd "'"$APP_DIR"'"
   nohup npm run dev > app.log 2>&1 &
'

echo "--- Remote setup finished successfully! ---"
