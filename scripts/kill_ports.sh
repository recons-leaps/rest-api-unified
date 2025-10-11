#!/bin/bash
# This script kills any processes listening on ports 1986 and 1987.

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
