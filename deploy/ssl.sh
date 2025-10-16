#!/bin/bash
#
# This script manages Let's Encrypt SSL certificates for a remote host.
# It connects to the specified remote host via SSH to perform the following actions:
# 1. Prompts the user for domains, including support for wildcards.
# 2. Checks for the existence of Let's Encrypt certificates for the specified domain.
# 3. If certificates are not found, it attempts to install them using certbot with DNS validation.
# 4. Copies the generated fullchain.pem and privkey.pem files to a specified directory on the remote server.
# 5. Uses rsync to download the certificate files from the remote server to a local directory.
#
# This ensures that the local workspace has the most up-to-date SSL certificates from the remote host.

set -e

# --- Configuration ---
REMOTE_HOST="api.tjcoder.com"
REMOTE_USER="tj" # User with sudo/root privileges to run certbot
EMAIL="tj@tjcoder.com" # Email for Let's Encrypt registration and recovery
REMOTE_PROJECT_DIR="~/rest-api-v2-stable-0.7.9"
REMOTE_CERT_DIR="$REMOTE_PROJECT_DIR/certificates"
LOCAL_CERT_DIR="../certificates"

# --- Pre-flight check ---
echo "This script will obtain/renew Let's Encrypt certificates for wildcard domains."
echo "This requires you to manually create DNS TXT records to verify domain ownership."
read -p "Enter the domains to certify (comma-separated) [*.tjcoder.com,tjcoder.com]: " DOMAINS
DOMAINS=${DOMAINS:-"*.tjcoder.com,tjcoder.com"}

# Determine the base domain for certificate path from the first domain in the list
FIRST_DOMAIN=$(echo $DOMAINS | cut -d ',' -f 1)
BASE_DOMAIN=${FIRST_DOMAIN//\*./}
echo "Using base domain for paths: $BASE_DOMAIN"

# --- Remote Execution ---
echo "Connecting to $REMOTE_HOST to manage SSL certificates..."

REMOTE_SCRIPT="
set -e
echo \"On remote host: \$HOSTNAME\"

# Check if certbot is installed
if ! command -v certbot &> /dev/null; then
    echo 'certbot could not be found. Attempting to install it...'
    # Check for apt-get (Debian/Ubuntu)
    if command -v apt-get &> /dev/null; then
        echo 'Found apt-get. Installing certbot...'
        sudo apt-get update -y
        sudo apt-get install -y certbot
    # Check for yum (CentOS/RHEL)
    elif command -v yum &> /dev/null; then
        echo 'Found yum. Installing certbot...'
        sudo yum install -y certbot
    else
        echo 'Could not find apt-get or yum. Please install certbot manually.'
        exit 1
    fi
fi

LE_CERT_PATH=\\\"/etc/letsencrypt/live/$BASE_DOMAIN/fullchain.pem\\\"

# Check if certificates exist, if not, create them
if [ ! -f \\\"\$LE_CERT_PATH\\\" ]; then
    echo 'Certificates for $DOMAINS not found. Attempting to generate them with certbot...'
    echo 'You will be prompted to create DNS TXT records. Please follow the instructions.'
    CERTBOT_DOMAINS=\$(echo \\\"$DOMAINS\\\" | sed 's/,/ -d /g' | sed 's/^/-d /')
    sudo certbot certonly --manual --preferred-challenges=dns \$CERTBOT_DOMAINS --agree-tos -m \\\"$EMAIL\\\"
else
    echo \\\"Certificates for $BASE_DOMAIN already exist.\\\"
    echo \\\"To renew, run 'sudo certbot renew' on the server. Manual intervention may be required for DNS challenges.\\\"
fi

# Ensure the remote certificates directory exists
REMOTE_PROJECT_DIR=\\\"~/rest-api-v2-stable-0.7.9\\\"
REMOTE_CERT_DIR=\\\"\\\$REMOTE_PROJECT_DIR/certificates\\\"
echo \\\"Ensuring remote directory exists: \\\$REMOTE_CERT_DIR\\\"
mkdir -p \\\"\\\$REMOTE_CERT_DIR\\\"

# Copy certificates to project directory, overwriting any existing ones
echo \\\"Copying certificates to \\\$REMOTE_CERT_DIR\\\"
sudo cp -L \\\"/etc/letsencrypt/live/$BASE_DOMAIN/fullchain.pem\\\" \\\"\\\$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem\\\"
sudo cp -L \\\"/etc/letsencrypt/live/$BASE_DOMAIN/privkey.pem\\\" \\\"\\\$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem\\\"
# Also change ownership so rsync can grab it
sudo chown \\\$(whoami):\\\$(whoami) \\\"\\\$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem\\\"
sudo chown \\\$(whoami):\\\$(whoami) \\\"\\\$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem\\\"

echo 'Remote operations completed successfully.'
"

ssh -t $REMOTE_USER@$REMOTE_HOST "\$REMOTE_SCRIPT"


# --- Synchronization ---
echo "Rsyncing certificates from $REMOTE_HOST to $LOCAL_CERT_DIR..."

rsync -avz --progress "$REMOTE_USER@$REMOTE_HOST:$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem" "$LOCAL_CERT_DIR/"
rsync -avz --progress "$REMOTE_USER@$REMOTE_HOST:$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem" "$LOCAL_CERT_DIR/"

echo "SSL certificates have been successfully synchronized."
