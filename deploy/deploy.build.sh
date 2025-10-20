#!/bin/bash
set -e

# --- Configuration ---
GREEN='\033[0;32m'
NC='\033[0m'

# --- Defaults ---
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
DEFAULT_REMOTE_DIR="/home/tj/rest-api-stable"
DEFAULT_REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"

# --- Arguments ---
REMOTE_TARGET=${1:-$DEFAULT_REMOTE_TARGET}
REMOTE_DIR=${2:-$DEFAULT_REMOTE_DIR}

# --- Build on remote ---
echo -e "${GREEN}Building project on ${REMOTE_TARGET}...${NC}"
ssh "${REMOTE_TARGET}" "source ~/.bashrc && cd ${REMOTE_DIR} && npm install && npm run build && sudo npm link"