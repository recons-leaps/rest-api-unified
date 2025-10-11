#!/bin/bash
# This script kills any processes listening on ports 1986 and 1987,
# and any screen session titled 'rest-api-v2'.

PORTS=(1986 1987)

for PORT in "${PORTS[@]}"; do
   PID=$(lsof -t -i:$PORT)
   if [ -n "$PID" ]; then
      echo "Killing process $PID on port $PORT"
      kill -9 $PID
   else
      echo "No process found on port $PORT"
   fi
done

# Find and kill screen sessions titled 'rest-api-v2'
SCREEN_SESSIONS=$(screen -ls | grep '\.rest-api-v2' | awk '{print $1}')

if [ -n "$SCREEN_SESSIONS" ]; then
   for SESSION in $SCREEN_SESSIONS; do
      echo "Killing screen session $SESSION"
      screen -S "$SESSION" -X quit
   done
else
   echo "No screen session titled 'rest-api-v2' found"
fi
