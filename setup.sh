#!/bin/bash
# Local setup for the ERP test case generator.
set -e

if ! command -v node &> /dev/null; then
    echo "Node.js is required. Install from https://nodejs.org/ and re-run."
    exit 1
fi

# Vite 7 needs Node 20.19+ or 22.12+. Earlier releases accept the install but
# crash at runtime, which is harder to diagnose than refusing up front.
NODE_VERSION=$(node -v | sed 's/^v//')
NODE_MAJOR=$(echo "$NODE_VERSION" | cut -d. -f1)
NODE_MINOR=$(echo "$NODE_VERSION" | cut -d. -f2)
node_ok=0
if [ "$NODE_MAJOR" -eq 20 ] && [ "$NODE_MINOR" -ge 19 ]; then node_ok=1; fi
if [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -ge 12 ]; then node_ok=1; fi
if [ "$NODE_MAJOR" -ge 23 ]; then node_ok=1; fi
if [ "$node_ok" -eq 0 ]; then
    echo "Node $NODE_VERSION is too old. Vite 7 needs Node 20.19+ or 22.12+."
    exit 1
fi

if [ ! -f .env ]; then
    cp .env.example .env
    echo "Created .env from .env.example. Edit it and set LLM_API_KEY before starting the dev server."
fi

cd web && npm install

echo
echo "Setup complete."
echo "  1. Edit .env in the project root and set LLM_API_KEY"
echo "  2. cd web && npm run dev"
