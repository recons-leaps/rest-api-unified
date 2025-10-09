#!/usr/bin/env bash
# Deploy script using rsync and ssh config
set -euo pipefail

# Defaults (can be overridden via environment variables)
REMOTE_HOST=${REMOTE_HOST:-api.tjcoder.com}
REMOTE_USER=${REMOTE_USER:-ubuntu}
REMOTE_PATH=${REMOTE_PATH:-/home/${REMOTE_USER}/rest-api}
BUILD_DIR=${BUILD_DIR:-dist}
SSH_CONFIG=${SSH_CONFIG:-"${HOME}/.config/ssh/config"}
RSYNC_OPTS=${RSYNC_OPTS:-"-avz --delete --progress"}
DRY_RUN=${DRY_RUN:-0}
FORCE=${FORCE:-0}

echo "Deploy settings:"
echo "  REMOTE_HOST=$REMOTE_HOST"
echo "  REMOTE_USER=$REMOTE_USER"
echo "  REMOTE_PATH=$REMOTE_PATH"
echo "  BUILD_DIR=$BUILD_DIR"
echo "  SSH_CONFIG=$SSH_CONFIG"

if ! command -v rsync >/dev/null 2>&1; then
  echo "rsync is not installed. Please install rsync and try again." >&2
  exit 2
fi

if [ ! -d "$BUILD_DIR" ]; then
  echo "Build directory '$BUILD_DIR' not found. Run 'npm run build' first." >&2
  exit 2
fi

if [ ! -f "$SSH_CONFIG" ]; then
  echo "SSH config file '$SSH_CONFIG' not found." >&2
  echo "If your SSH config is at a different path, set SSH_CONFIG env var or ensure your keys are available via the default SSH agent." >&2
  # Not fatal: allow using default ssh behaviour
else
  SSH_COMMAND="ssh -F $SSH_CONFIG"
fi

RSYNC_CMD=(rsync)
# Use -e with ssh command if SSH_CONFIG file exists
if [ -f "$SSH_CONFIG" ]; then
  RSYNC_CMD+=( -e "$SSH_COMMAND" )
fi

# Add options
RSYNC_CMD+=( $RSYNC_OPTS )

# Ensure remote path exists (using ssh)
echo "Ensuring remote path exists on $REMOTE_HOST..."
if [ -f "$SSH_CONFIG" ]; then
  ssh -F "$SSH_CONFIG" "$REMOTE_USER@$REMOTE_HOST" "mkdir -p '$REMOTE_PATH'" || true
else
  ssh "$REMOTE_USER@$REMOTE_HOST" "mkdir -p '$REMOTE_PATH'" || true
fi

if [ "$DRY_RUN" != "0" ]; then
  echo "Performing dry-run..."
  if [ -f "$SSH_CONFIG" ]; then
    ${RSYNC_CMD[@]} --dry-run "$BUILD_DIR/" "$REMOTE_USER@$REMOTE_HOST:$REMOTE_PATH/"
  else
    rsync $RSYNC_OPTS --dry-run "$BUILD_DIR/" "$REMOTE_USER@$REMOTE_HOST:$REMOTE_PATH/"
  fi
  echo "Dry run complete. Set DRY_RUN=0 to perform the actual deploy or run with FORCE=1 to skip confirmation." 
  exit 0
fi

if [ "$FORCE" != "1" ]; then
  read -p "About to rsync '$BUILD_DIR/' -> $REMOTE_USER@$REMOTE_HOST:$REMOTE_PATH. Continue? [y/N] " yn
  case "$yn" in
    [Yy]* ) ;;
    * ) echo "Aborting."; exit 1;;
  esac
fi

echo "Starting rsync..."
if [ -f "$SSH_CONFIG" ]; then
  # shellcheck disable=SC2086
  eval rsync -e "ssh -F $SSH_CONFIG" $RSYNC_OPTS "$BUILD_DIR/" "$REMOTE_USER@$REMOTE_HOST:$REMOTE_PATH/"
else
  rsync $RSYNC_OPTS "$BUILD_DIR/" "$REMOTE_USER@$REMOTE_HOST:$REMOTE_PATH/"
fi

echo "Deploy finished."
