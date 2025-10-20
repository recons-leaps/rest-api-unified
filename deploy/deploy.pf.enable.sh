#!/bin/bash
set -e

# Default ports, can be overridden by command-line arguments
HTTP_PORT=${1:-1986}
HTTPS_PORT=${2:-1987}

# Define color codes
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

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
iptables -t nat -A PREROUTING -p tcp --dport 80 -j REDIRECT --to-port "${HTTP_PORT}"
iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-port "${HTTPS_PORT}"
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 80 -j REDIRECT --to-port "${HTTP_PORT}"
iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 443 -j REDIRECT --to-port "${HTTPS_PORT}"

echo -e "${BLUE}INFO:${NC} Saving iptables rules..."
netfilter-persistent save
echo -e "${GREEN}iptables rules configured and saved.${NC}"
