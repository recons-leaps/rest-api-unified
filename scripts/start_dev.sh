#!/bin/bash
# This script starts the rest-api-v2 development server in a detached screen session.


# Get the directory of the script
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"

# Kill any existing processes on the required ports
"$SCRIPT_DIR/kill_ports.sh"

# Change to the project's root directory (one level up from the script's directory)
cd "$SCRIPT_DIR/.."

# Start npm run dev in a detached screen session named "rest-api-v2"
screen -S rest-api-v2 -d -m bash -c 'source ~/.nvm/nvm.sh && source ~/.bashrc && npm run dev &> app.log'

echo "Started 'npm run dev' in a detached screen session named 'rest-api-v2'."
echo "To attach to the session, run: screen -r rest-api-v2"
