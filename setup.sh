#!/bin/bash
# Local setup for the ERP test case generator.
set -e

if ! command -v node &> /dev/null; then
    echo "Node.js is required. Install from https://nodejs.org/ and re-run."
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
