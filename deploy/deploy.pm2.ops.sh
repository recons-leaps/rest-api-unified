#!/bin/bash
set -e

# --- Configuration ---
REMOTE_TARGET=$1
REMOTE_DIR=$2
PM2_APP_NAME=$3

# Define color codes
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

function display_pm2_menu() {
    echo -e "${BLUE}--- PM2 Operations ---${NC}"
    echo -e "Target: ${YELLOW}${REMOTE_TARGET}${NC}"
    echo -e "App Name: ${YELLOW}${PM2_APP_NAME}${NC}"
    echo ""
    echo "Please select a PM2 operation:"
    echo ""
    echo -e "[1] PM2 Status"
    echo -e "[2] PM2 Monitor"
    echo -e "[3] Attach to PM2 Logs"
    echo ""
    echo -e "[B] Back to Main Menu"
    echo ""
}

while true; do
    display_pm2_menu
    read -p "Enter your choice [1-3, B]: " choice

    case $choice in
        1)
            echo -e "${GREEN}--- Getting PM2 Status... ---${NC}"
            ssh -t "${REMOTE_TARGET}" "pm2 status"
            ;;
        2)
            echo -e "${GREEN}--- Launching PM2 Monitor... ---${NC}"
            ssh -t "${REMOTE_TARGET}" "pm2 monit"
            ;;
        3)
            echo -e "${GREEN}--- Attaching to PM2 Logs... ---${NC}"
            ssh -t "${REMOTE_TARGET}" "pm2 logs ${PM2_APP_NAME}"
            ;;
        b|B)
            echo -e "${BLUE}Returning to main menu...${NC}"
            exit 0
            ;;
        *)
            echo -e "${RED}Invalid option selected. Please try again.${NC}"
            ;;
    esac
    echo -e "${GREEN}--- Operation completed. ---${NC}\n"
done
