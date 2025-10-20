#!/bin/bash
set -e

# Default ports, can be overridden by command-line arguments
HTTP_PORT=${1:-1986}
HTTPS_PORT=${2:-1987}

# Define color codes
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${GREEN}--- Disabling iptables Port Forwarding ---${NC}"

echo -e "${BLUE}INFO:${NC} Deleting port forwarding rules..."
# Use || true to prevent errors if the rules do not exist
iptables -t nat -D PREROUTING -p tcp --dport 80 -j REDIRECT --to-port "${HTTP_PORT}" || true
iptables -t nat -D PREROUTING -p tcp --dport 443 -j REDIRECT --to-port "${HTTPS_PORT}" || true
iptables -t nat -D OUTPUT -p tcp -d 127.0.0.1 --dport 80 -j REDIRECT --to-port "${HTTP_PORT}" || true
iptables -t nat -D OUTPUT -p tcp -d 127.0.0.1 --dport 443 -j REDIRECT --to-port "${HTTPS_PORT}" || true

echo -e "${BLUE}INFO:${NC} Saving iptables rules..."
netfilter-persistent save
echo -e "${GREEN}iptables port forwarding rules have been disabled and saved.${NC}"
