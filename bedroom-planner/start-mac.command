#!/bin/bash
# Double-click to launch the Bedroom Planner on macOS.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Download the LTS version from https://nodejs.org and try again."
  read -n 1 -s -r -p "Press any key to close"; exit 1
fi
( sleep 1; open "http://localhost:8080" ) &
node server.js
