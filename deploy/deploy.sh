#!/usr/bin/env bash
# Deploy script using rsync and ssh config
set -euo pipefail

# Defaults (can be overridden via environment variables)
REST_DEPLOY_REMOTE_HOST=${REST_DEPLOY_REMOTE_HOST:-api.tjcoder.com}
REST_DEPLOY_REMOTE_USER=${REST_DEPLOY_REMOTE_USER:-tj}
REST_DEPLOY_REMOTE_PATH=${REST_DEPLOY_REMOTE_PATH:-/home/${REST_DEPLOY_REMOTE_USER}/rest-api}
REST_DEPLOY_BUILD_DIR=${REST_DEPLOY_BUILD_DIR:-dist}
REST_DEPLOY_SSH_CONFIG=${REST_DEPLOY_SSH_CONFIG:-"${HOME}/.ssh/config"}
REST_DEPLOY_RSYNC_OPTS=${REST_DEPLOY_RSYNC_OPTS:-"-avz --delete --progress"}
REST_DEPLOY_DRY_RUN=${REST_DEPLOY_DRY_RUN:-0}
REST_DEPLOY_FORCE=${REST_DEPLOY_FORCE:-0}

echo "Deploy settings:"
echo "  REST_DEPLOY_REMOTE_HOST=$REST_DEPLOY_REMOTE_HOST"
echo "  REST_DEPLOY_REMOTE_USER=$REST_DEPLOY_REMOTE_USER"
echo "  REST_DEPLOY_REMOTE_PATH=$REST_DEPLOY_REMOTE_PATH"
echo "  REST_DEPLOY_BUILD_DIR=$REST_DEPLOY_BUILD_DIR"
echo "  REST_DEPLOY_SSH_CONFIG=$REST_DEPLOY_SSH_CONFIG"

if ! command -v rsync >/dev/null 2>&1; then
  echo "rsync is not installed. Please install rsync and try again." >&2
  exit 2
fi

# Validate build dir
if [ ! -d "$REST_DEPLOY_BUILD_DIR" ]; then
  echo "Build directory '$REST_DEPLOY_BUILD_DIR' not found. Run 'npm run build' first." >&2
  exit 2
fi

# SSH config handling
if [ ! -f "$REST_DEPLOY_SSH_CONFIG" ]; then
  echo "SSH config file '$REST_DEPLOY_SSH_CONFIG' not found." >&2
  echo "If your SSH config is at a different path, set REST_DEPLOY_SSH_CONFIG env var or ensure your keys are available via the default SSH agent." >&2
  # Not fatal: allow using default ssh behaviour
else
  SSH_COMMAND="ssh -F $REST_DEPLOY_SSH_CONFIG"
fi

RSYNC_CMD=(rsync)
# Use -e with ssh command if SSH config file exists
if [ -f "$REST_DEPLOY_SSH_CONFIG" ]; then
  RSYNC_CMD+=( -e "$SSH_COMMAND" )
fi

# Add options
RSYNC_CMD+=( $REST_DEPLOY_RSYNC_OPTS )

# Ensure remote path exists (using ssh)
echo "Ensuring remote path exists on $REST_DEPLOY_REMOTE_HOST..."
if [ -f "$REST_DEPLOY_SSH_CONFIG" ]; then
  ssh -F "$REST_DEPLOY_SSH_CONFIG" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST" "mkdir -p '$REST_DEPLOY_REMOTE_PATH'" || true
else
  ssh "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST" "mkdir -p '$REST_DEPLOY_REMOTE_PATH'" || true
fi

if [ "$REST_DEPLOY_DRY_RUN" != "0" ]; then
  echo "Performing dry-run..."
  if [ -f "$REST_DEPLOY_SSH_CONFIG" ]; then
    ${RSYNC_CMD[@]} --dry-run "$REST_DEPLOY_BUILD_DIR/" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST:$REST_DEPLOY_REMOTE_PATH/"
  else
    rsync $REST_DEPLOY_RSYNC_OPTS --dry-run "$REST_DEPLOY_BUILD_DIR/" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST:$REST_DEPLOY_REMOTE_PATH/"
  fi
  echo "Dry run complete. Set REST_DEPLOY_DRY_RUN=0 to perform the actual deploy or run with REST_DEPLOY_FORCE=1 to skip confirmation." 
  exit 0
fi

if [ "$REST_DEPLOY_FORCE" != "1" ]; then
  read -p "About to rsync '$REST_DEPLOY_BUILD_DIR/' -> $REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST:$REST_DEPLOY_REMOTE_PATH. Continue? [y/N] " yn
  case "$yn" in
    [Yy]* ) ;;
    * ) echo "Aborting."; exit 1;;
  esac
fi

echo "Starting rsync..."
if [ -f "$REST_DEPLOY_SSH_CONFIG" ]; then
  # shellcheck disable=SC2086
  eval rsync -e "ssh -F $REST_DEPLOY_SSH_CONFIG" $REST_DEPLOY_RSYNC_OPTS "$REST_DEPLOY_BUILD_DIR/" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST:$REST_DEPLOY_REMOTE_PATH/"
else
  rsync $REST_DEPLOY_RSYNC_OPTS "$REST_DEPLOY_BUILD_DIR/" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST:$REST_DEPLOY_REMOTE_PATH/"
fi

echo "Deploy finished."

# --- Post-deploy initialization on remote host ---
echo "Running remote initialization on $REST_DEPLOY_REMOTE_HOST..."

REMOTE_INIT_SH=$(cat <<'REMOTE_INIT'
set -euo pipefail

# On remote: install production dependencies if package.json exists
if [ -f package.json ]; then
  if command -v npm >/dev/null 2>&1; then
    echo "[remote] Installing production npm dependencies..."
    sudo npm ci --only=production || sudo npm install --only=production || true
  else
    echo "[remote] npm not found; skipping npm install"
  fi
fi

# Create a systemd service to run the Node app
SERVICE_NAME="ergo"
APP_USER="${REST_DEPLOY_REMOTE_USER}"
APP_DIR="$REST_DEPLOY_REMOTE_PATH"
APP_PORT=3000
NODE_BIN="/usr/bin/node"

SERVICE_PATH="/etc/systemd/system/${SERVICE_NAME}.service"

echo "[remote] Writing systemd service to ${SERVICE_PATH}..."
sudo tee "${SERVICE_PATH}" > /dev/null <<SERVICE_UNIT
[Unit]
Description=Ergo REST API
After=network.target

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=${APP_PORT}
ExecStart=${NODE_BIN} ${APP_DIR}/dist/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICE_UNIT

echo "[remote] Reloading systemd and starting ${SERVICE_NAME}..."
sudo systemctl daemon-reload || true
sudo systemctl enable --now ${SERVICE_NAME} || sudo systemctl restart ${SERVICE_NAME} || true

# Nginx site config to proxy 80 -> APP_PORT and optionally enable TLS if certs exist
NGINX_SITE="/etc/nginx/sites-available/${SERVICE_NAME}"
echo "[remote] Writing nginx site config to ${NGINX_SITE}..."
sudo tee "${NGINX_SITE}" > /dev/null <<NGINX_CONF
server {
    listen 80;
    server_name api.tjcoder.com;

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
NGINX_CONF

sudo ln -sf "${NGINX_SITE}" "/etc/nginx/sites-enabled/${SERVICE_NAME}"
echo "[remote] Testing nginx config and reloading..."
sudo nginx -t && sudo systemctl reload nginx || echo "[remote] nginx reload failed or nginx not installed"

echo "[remote] Post-deploy initialization complete."
REMOTE_INIT
)

if [ -f "$REST_DEPLOY_SSH_CONFIG" ]; then
  ssh -F "$REST_DEPLOY_SSH_CONFIG" "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST" "bash -s" <<'SSH_EOF'
$REMOTE_INIT
SSH_EOF
else
  ssh "$REST_DEPLOY_REMOTE_USER@$REST_DEPLOY_REMOTE_HOST" "bash -s" <<'SSH_EOF'
$REMOTE_INIT
SSH_EOF
fi

echo "Remote initialization finished."
