#!/bin/bash
set -e

# --- Configuration ---
# Define color codes for easy parsing of the readout
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# --- Get Package Version ---
PACKAGE_VERSION=$(grep '"version":' ./package.json | cut -d '"' -f 4)

# --- Load Configurable Settings ---
CONFIG_FILE="./deploy/.deploy.config"

# Set default values
DEFAULT_REMOTE_DIR="/home/tj/rest-api-stable"
DEFAULT_PM2_APP_NAME="rest-api-stable"
DEFAULT_HTTP_PORT="1986"
DEFAULT_HTTPS_PORT="1987"

# Load from config file if it exists
if [ -f "$CONFIG_FILE" ]; then
   source "$CONFIG_FILE"
fi

# Remote Server Details
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"
REMOTE_DIR="${REMOTE_DIR:-$DEFAULT_REMOTE_DIR}"
PM2_APP_NAME="${PM2_APP_NAME:-$DEFAULT_PM2_APP_NAME}"
HTTP_PORT="${HTTP_PORT:-$DEFAULT_HTTP_PORT}"
HTTPS_PORT="${HTTPS_PORT:-$DEFAULT_HTTPS_PORT}"

# --- Pre-flight Check ---
# This script assumes it is being run from the project root directory.
if [ ! -d "./deploy" ]; then
   echo -e "${RED}ERROR: This script must be run from the project root directory (the one containing the 'deploy' folder).${NC}"
   exit 1
fi

function configure_settings() {
   read -p "Enter new Remote Directory [${REMOTE_DIR}]: " new_remote_dir
   REMOTE_DIR=${new_remote_dir:-$REMOTE_DIR}

   read -p "Enter new PM2 App Name [${PM2_APP_NAME}]: " new_pm2_app_name
   PM2_APP_NAME=${new_pm2_app_name:-$PM2_APP_NAME}

   read -p "Enter new HTTP Port [${HTTP_PORT}]: " new_http_port
   HTTP_PORT=${new_http_port:-$HTTP_PORT}

   read -p "Enter new HTTPS Port [${HTTPS_PORT}]: " new_https_port
   HTTPS_PORT=${new_https_port:-$HTTPS_PORT}

   # Save the new configuration
   echo "REMOTE_DIR=\"${REMOTE_DIR}\"" > "$CONFIG_FILE"
   echo "PM2_APP_NAME=\"${PM2_APP_NAME}\"" >> "$CONFIG_FILE"
   echo "HTTP_PORT=\"${HTTP_PORT}\"" >> "$CONFIG_FILE"
   echo "HTTPS_PORT=\"${HTTPS_PORT}\"" >> "$CONFIG_FILE"
   echo -e "${GREEN}Configuration saved to ${CONFIG_FILE}${NC}"
   echo ""
}

# --- Configuration Menu ---
echo -e "${BLUE}--- Deployment Configuration ---${NC}"
echo "Current settings:"
echo -e "  A) Remote Directory: ${YELLOW}${REMOTE_DIR}${NC}"
echo -e "  B) PM2 App Name:    ${YELLOW}${PM2_APP_NAME}${NC}"
echo -e "  C) HTTP Port:       ${YELLOW}${HTTP_PORT}${NC}"
echo -e "  D) HTTPS Port:      ${YELLOW}${HTTPS_PORT}${NC}"
echo ""
read -p "Press Enter to accept, or type 'c' to change: " configure_choice

if [[ "$configure_choice" == "c" || "$configure_choice" == "C" ]]; then
   configure_settings
fi

function display_menu() {
   echo -e "\033[1;34m--- Ergo Deployment Assistant ---${NC}"
   echo -e "Version: ${YELLOW}${PACKAGE_VERSION}${NC}"
   echo -e "Branch: ${YELLOW}$(git rev-parse --abbrev-ref HEAD)${NC}"
   echo ""
   echo "Please select a deployment option:"
   echo ""
   echo -e "[1] Synchronize and upload files to ${GREEN}${REMOTE_HOST}${NC}"
   echo -e "[2] Remotely build the deployment in directory ${GREEN}${REMOTE_DIR}${NC}"
   echo -e "[3] Remotely install/reinstall/start PM2 instance"
   echo -e "[4] Remotely configure packet filter rules"
   echo -e "[5] Full Deployment (runs steps 1-4)"
   echo -e "[6] Disable packet filter rules"
   echo -e "[7] Verify packet filter status/configuration"
   echo -e "[8] PM2 Operations"
   echo ""
   echo -e "- [C] Change Settings"
   echo -e "- [Q] Quit Deployment Assistant"
   echo ""
}

while true; do
   display_menu

   # --- User Input ---
   read -p "Enter your choice [1-8, C, Q]: " choice

   # --- Action ---
   # The other deploy scripts are expected to be in the './deploy/' subdirectory.
   # Ensure they are executable with 'chmod +x deploy/*.sh'

   case $choice in
      1)
         echo -e "${GREEN}--- Option 1: Syncing files... ---${NC}"
         ./deploy/deploy.rsync.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
         ;;
      2)
         echo -e "${GREEN}--- Option 2: Building remote... ---${NC}\n"
         ./deploy/deploy.build.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
         ;;
      3)
         echo -e "${GREEN}--- Option 3: Managing PM2 instance... ---${NC}\n"
         ./deploy/deploy.pm2.sh "${REMOTE_TARGET}" "${REMOTE_DIR}" "${PM2_APP_NAME}"
         ;;
      4)
         echo -e "${GREEN}--- Option 4: Configuring packet filter... ---${NC}\n"
         scp ./deploy/deploy.pf.enable.sh "${REMOTE_TARGET}:/tmp/deploy.pf.enable.sh"
         ssh -t "${REMOTE_TARGET}" "chmod +x /tmp/deploy.pf.enable.sh && sudo /tmp/deploy.pf.enable.sh ${HTTP_PORT} ${HTTPS_PORT}"
         ;;
      5)
         echo -e "${GREEN}--- Option 5: Full Deployment (running steps 1-4)... ---${NC}\n"
         echo -e "${BLUE}Step 1: Syncing files...${NC}"
         ./deploy/deploy.rsync.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
         echo ""
         echo -e "${BLUE}Step 2: Building remote...${NC}"
         ./deploy/deploy.build.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
         echo ""
         echo -e "${BLUE}Step 3: Managing PM2 instance...${NC}"
         ./deploy/deploy.pm2.sh "${REMOTE_TARGET}" "${REMOTE_DIR}" "${PM2_APP_NAME}"
         echo ""
         echo -e "${BLUE}Step 4: Configuring packet filter...${NC}"
         scp ./deploy/deploy.pf.enable.sh "${REMOTE_TARGET}:/tmp/deploy.pf.enable.sh"
         ssh -t "${REMOTE_TARGET}" "chmod +x /tmp/deploy.pf.enable.sh && sudo /tmp/deploy.pf.enable.sh ${HTTP_PORT} ${HTTPS_PORT}"
         ;;
      6)
         echo -e "${GREEN}--- Option 6: Disabling packet filter... ---${NC}\n"
         scp ./deploy/deploy.pf.disable.sh "${REMOTE_TARGET}:/tmp/deploy.pf.disable.sh"
         ssh -t "${REMOTE_TARGET}" "chmod +x /tmp/deploy.pf.disable.sh && sudo /tmp/deploy.pf.disable.sh ${HTTP_PORT} ${HTTPS_PORT}"
         ;;
      7)
         echo -e "${GREEN}--- Option 7: Verifying packet filter status... ---${NC}\n"
         ssh -t "${REMOTE_TARGET}" "sudo iptables -t nat -L"
         ;;
      8)
         echo -e "${GREEN}--- Option 8: Entering PM2 Operations menu... ---${NC}\n"
         chmod +x ./deploy/deploy.pm2.ops.sh
         ./deploy/deploy.pm2.ops.sh "${REMOTE_TARGET}" "${REMOTE_DIR}" "${PM2_APP_NAME}"
         ;;
      c|C)
         configure_settings
         continue
         ;;
      q|Q)
         echo -e "${BLUE}Quitting deployment assistant.${NC}\n"
         exit 0
         ;;
      *)
         echo -e "${RED}Invalid option selected. Please try again.${NC}\n"
         ;;
   esac

   echo -e "${GREEN}--- Selected deployment action completed successfully! ---${NC}\n"
   echo ""
done