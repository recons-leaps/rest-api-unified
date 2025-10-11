#!/bin/bash

# Establishes an SSH tunnel to forward local port 27017 to the remote host's port 27017.
#
# -N: Do not execute a remote command. This is useful for just forwarding ports.
# -L 27017:localhost:27017: Binds local port 27017 to port 27017 on the remote server.
#
# The tunnel will remain active as long as this script is running.
# Press Ctrl+C to terminate the script and close the tunnel.

# Function to clean up the background process on exit
cleanup() {
   echo -e "\nClosing SSH tunnel."
   # Kill the background SSH process
   if [ -n "$TUNNEL_PID" ]; then
      kill $TUNNEL_PID
   fi
   exit
}

# Trap Ctrl+C (SIGINT) and script termination (SIGTERM) to run the cleanup function
trap cleanup SIGINT SIGTERM

# Start the SSH tunnel in the background
ssh -N -L 27017:localhost:27017 tj@api.tjcoder.com &
TUNNEL_PID=$!

echo "SSH tunnel established successfully!"
echo "Forwarding localhost:27017 to api.tjcoder.com:27017"
echo "Press Ctrl+C to stop."

# Wait for the tunnel process to end
wait $TUNNEL_PID