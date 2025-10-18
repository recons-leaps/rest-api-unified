#!/bin/bash
set -e

# --- Configuration ---
GREEN='\033[0;32m'
NC='\033[0m'

# --- Defaults ---
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
DEFAULT_REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"
DEFAULT_REMOTE_DIR="/home/tj/rest-api-stable"
DEFAULT_PM2_APP_NAME="rest-api-stable"

# --- Arguments ---
REMOTE_TARGET=${1:-$DEFAULT_REMOTE_TARGET}
REMOTE_DIR=${2:-$DEFAULT_REMOTE_DIR}
PM2_APP_NAME=${3:-$DEFAULT_PM2_APP_NAME}

# --- PM2 Operation ---
echo -e "${GREEN}Starting/restarting application '${PM2_APP_NAME}' with PM2 on ${REMOTE_TARGET}...${NC}"
ssh "${REMOTE_TARGET}" "source ~/.bashrc && cd ${REMOTE_DIR} && pm2 delete ${PM2_APP_NAME} > /dev/null 2>&1 || true && pm2 start ecosystem.config.js --env production && pm2 save"
