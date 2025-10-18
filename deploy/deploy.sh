#!/bin/bash
set -e

# --- Configuration ---
# Define color codes for easy parsing of the readout
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Remote server details (shared across deployment scripts)
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
REMOTE_DIR="/home/tj/rest-api-stable"
REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"
PM2_APP_NAME="rest-api-stable"

# --- Pre-flight Check ---
# This script assumes it is being run from the project root directory.
if [ ! -d "./deploy" ]; then
   echo -e "${RED}ERROR: This script must be run from the project root directory (the one containing the 'deploy' folder).${NC}"
   exit 1
fi

# --- Deployment Menu ---
echo -e "${BLUE}--- Deployment Assistant ---${NC}"
echo "Please select a deployment option:"
echo ""
echo -e "1. Synchronize and upload files to ${GREEN}${REMOTE_HOST}${NC}"
echo -e "2. Remotely build the deployment in directory ${GREEN}${REMOTE_DIR}${NC}"
echo -e "3. Remotely install/reinstall/start PM2 instance"
echo -e "4. Remotely install runtime and dependencies, sync and upload, build, initialize and deploy."
echo ""

# --- User Input ---
read -p "Enter your choice [1-4]: " choice

# --- Action ---
# The other deploy scripts are expected to be in the './deploy/' subdirectory.
# Ensure they are executable with 'chmod +x deploy/*.sh'

case $choice in
   1)
      echo -e "${GREEN}--- Option 1: Syncing files... ---${NC}"
      ./deploy/deploy.rsync.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
      ;;
   2)
      echo -e "${GREEN}--- Option 2: Building remote... ---${NC}"
      ./deploy/deploy.build.sh "${REMOTE_TARGET}" "${REMOTE_DIR}"
      ;;
   3)
      echo -e "${GREEN}--- Option 3: Managing PM2 instance... ---${NC}"
      # Note: deploy.pm2.sh is not provided but is assumed to exist and be executable.
      ./deploy/deploy.pm2.sh "${REMOTE_TARGET}" "${REMOTE_DIR}" "${PM2_APP_NAME}"
      ;;
   4)
      echo -e "${GREEN}--- Option 4: Full deployment... ---${NC}"
      ./deploy/deploy.install.sh
      ;;
   *)
      echo -e "${RED}Invalid option selected. Exiting.${NC}"
      exit 1
      ;;
esac

echo -e "${GREEN}--- Selected deployment action completed successfully! ---${NC}"