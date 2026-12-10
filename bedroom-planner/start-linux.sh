#!/bin/bash
# Launch the Bedroom Planner on Linux.
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Install Node.js 18+ first (https://nodejs.org)"; exit 1; }
( sleep 1; xdg-open "http://localhost:8080" >/dev/null 2>&1 ) &
node server.js
