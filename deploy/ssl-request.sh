#!/bin/bash
#
# Step 1 of 2: Request SSL certificates and get DNS validation challenges.
# This script connects to the remote host and starts the certbot process
# to obtain the DNS TXT records required for wildcard certificate validation.

set -e

# --- Configuration ---
REMOTE_HOST="api.tjcoder.com"
REMOTE_USER="tj"
EMAIL="tj@tjcoder.com"

# --- Pre-flight check ---
echo "This script will request Let's Encrypt certificates for wildcard domains."
read -p "Enter the domains to certify (comma-separated) [*.tjcoder.com,tjcoder.com]: " DOMAINS
DOMAINS=${DOMAINS:-"*.tjcoder.com,tjcoder.com"}

FIRST_DOMAIN=$(echo $DOMAINS | cut -d ',' -f 1)
BASE_DOMAIN=${FIRST_DOMAIN//\*./}
echo "Using base domain for paths: $BASE_DOMAIN"

# --- Remote Execution ---
echo "Connecting to $REMOTE_HOST to request SSL certificates..."

REMOTE_SCRIPT="
set -e
echo 'On remote host: \$HOSTNAME'

if ! command -v certbot &> /dev/null; then
    echo 'certbot could not be found. Attempting to install it...'
    if command -v apt-get &> /dev/null; then
        sudo apt-get update -y && sudo apt-get install -y certbot
    elif command -v yum &> /dev/null; then
        sudo yum install -y certbot
    else
        echo 'Could not find apt-get or yum. Please install certbot manually.'
        exit 1
    fi
fi

echo 'Requesting certificate... Please follow the instructions to create DNS TXT records.'
CERTBOT_DOMAINS=\$(echo \\\"$DOMAINS\\\" | sed 's/,/ -d /g' | sed 's/^/-d /')
sudo certbot certonly --manual --preferred-challenges=dns \$CERTBOT_DOMAINS --agree-tos -m \\\"$EMAIL\\\"
"

echo "Please run the following command in your terminal to proceed:"
echo ""
echo "ssh -t $REMOTE_USER@$REMOTE_HOST \\\"$REMOTE_SCRIPT\\\""

echo ""
echo "------------------------------------------------------------------"
echo "DNS TXT records have been provided."
echo "Please create the records in your DNS provider's control panel."
echo "After the DNS records have been created and propagated, run the following script to complete the process:"
echo "./deploy/ssl-retrieve.sh"
echo "------------------------------------------------------------------"
