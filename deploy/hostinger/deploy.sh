#!/usr/bin/env bash
# Deploy FeedbackHub to the Hostinger VPS (https://feedbackhub.vickycore.io).
# Usage (from the repo root, Git Bash/Linux/macOS):  bash deploy/hostinger/deploy.sh
# Uploads the code (never the local .env) and rebuilds the containers. The server keeps its own
# /opt/apps/feedbackhub/.env with production secrets.
set -euo pipefail

HOST="${DEPLOY_HOST:-root@189.72.156.13}"
APP_DIR="${DEPLOY_DIR:-/opt/apps/feedbackhub}"
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.vps.yml"

cd "$(dirname "$0")/../.."

echo "Uploading code to $HOST:$APP_DIR ..."
tar czf - \
  --exclude=./.git --exclude=node_modules --exclude=.venv --exclude=dist --exclude=coverage \
  --exclude=.env --exclude='*.db' --exclude=__pycache__ --exclude=.mypy_cache \
  --exclude=.pytest_cache --exclude=.ruff_cache --exclude=htmlcov --exclude=.coverage \
  . | ssh "$HOST" "mkdir -p '$APP_DIR' && tar xzf - -C '$APP_DIR'"

echo "Building and starting containers ..."
ssh "$HOST" "cd '$APP_DIR' && test -f .env || { echo 'Missing $APP_DIR/.env (see README)'; exit 1; }; \
  $COMPOSE up -d --build && $COMPOSE ps"

echo "Done: https://feedbackhub.vickycore.io"
