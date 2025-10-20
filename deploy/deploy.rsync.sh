#!/bin/bash
set -e

# --- Configuration ---
# Define color codes for easy parsing of the readout
GREEN='\033[0;32m'
NC='\033[0m' # No Color

# Remote server details with defaults
REMOTE_USER="tj"
REMOTE_HOST="api.tjcoder.com"
DEFAULT_REMOTE_DIR="/home/tj/rest-api-stable"
DEFAULT_REMOTE_TARGET="${REMOTE_USER}@${REMOTE_HOST}"

# Use arguments if provided, otherwise use defaults
REMOTE_TARGET=${1:-$DEFAULT_REMOTE_TARGET}
REMOTE_DIR=${2:-$DEFAULT_REMOTE_DIR}

# --- Ensure remote directory exists ---
echo -e "${GREEN}Ensuring remote directory exists at ${REMOTE_TARGET}:${REMOTE_DIR}...${NC}"
ssh "${REMOTE_TARGET}" "mkdir -p ${REMOTE_DIR}"

# --- Sync project files to remote ---
echo -e "${GREEN}Syncing project files via rsync to ${REMOTE_TARGET}:${REMOTE_DIR}...${NC}"
rsync -avzk --progress --exclude 'node_modules' --exclude 'deploy' . "${REMOTE_TARGET}:${REMOTE_DIR}"
