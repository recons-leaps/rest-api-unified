#!/bin/bash
#
# Step 2 of 2: Complete SSL certificate validation and retrieve files.
# This script reconnects to the remote host to finalize the certbot
# validation process and rsyncs the generated certificates to the local machine.

echo 'On remote host: \$HOSTNAME'
echo 'Certbot will now attempt to validate your domain.'
echo 'Please ensure you have created the DNS TXT records.'
read -p 'Press Enter to continue...'
echo 'Ensuring remote directory exists: \$REMOTE_CERT_DIR'
echo 'Copying certificates to \$REMOTE_CERT_DIR'
echo 'Remote operations completed successfully.'
set -e

# --- Configuration ---
REMOTE_HOST="api.tjcoder.com"
REMOTE_USER="tj"
REMOTE_PROJECT_DIR="~/rest-api-v2-stable-0.7.9"
LOCAL_CERT_DIR="../certificates"

# --- Pre-flight check ---
read -p "Enter the base domain for the certificate (e.g., tjcoder.com): " BASE_DOMAIN
if [ -z "$BASE_DOMAIN" ]; then
    echo "Base domain cannot be empty."
    exit 1
fi

REMOTE_CERT_DIR="$REMOTE_PROJECT_DIR/certificates"

# --- Remote Execution ---
echo "Connecting to $REMOTE_HOST to complete validation and retrieve certificates..."

# Build remote script. Note: $BASE_DOMAIN is expanded locally so remote gets the correct target.
REMOTE_SCRIPT="set -e
echo 'On remote host: \$HOSTNAME'

echo 'Certbot will now attempt to validate your domain.'
echo 'Please ensure you have created the DNS TXT records.'
read -p 'Press Enter to continue...'

echo 'Ensuring remote directory exists: $REMOTE_CERT_DIR'
mkdir -p $REMOTE_CERT_DIR

echo 'Copying certificates to $REMOTE_CERT_DIR'
sudo cp -L "/etc/letsencrypt/live/$BASE_DOMAIN/fullchain.pem" "$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem"
sudo cp -L "/etc/letsencrypt/live/$BASE_DOMAIN/privkey.pem" "$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem"
sudo chown $(whoami):$(whoami) "$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem"
sudo chown $(whoami):$(whoami) "$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem"

echo 'Remote operations completed successfully.'"

ssh -t "$REMOTE_USER@$REMOTE_HOST" "$REMOTE_SCRIPT"

# --- Synchronization ---
echo "Rsyncing certificates from $REMOTE_HOST to $LOCAL_CERT_DIR..."

rsync -avz --progress "$REMOTE_USER@$REMOTE_HOST:$REMOTE_CERT_DIR/$BASE_DOMAIN.fullchain.pem" "$LOCAL_CERT_DIR/"
rsync -avz --progress "$REMOTE_USER@$REMOTE_HOST:$REMOTE_CERT_DIR/$BASE_DOMAIN.privkey.pem" "$LOCAL_CERT_DIR/"

echo "SSL certificates have been successfully synchronized."
