#!/usr/bin/env bash
# Deploy this checkout to the exe.dev VM trove-app (https://trove-app.exe.xyz).
#
# Usage: scripts/deploy.sh [label]      label names the database backup (default: the branch)
#
# What it does, in order:
#   1. refuses a dirty tree or a branch behind origin/main (the rsync ships the working tree,
#      so either would put unreviewed edits live or roll back merged work);
#   2. backs up the live SQLite database (sqlite's backup API inside the container) to
#      ~/backups/ on the VM;
#   3. rsyncs the tree to ~/trove, keeping the VM's .env (the API key) and its data;
#   4. rebuilds and restarts the container, then waits for /api/health from inside the VM
#      (the public URL is behind exe.dev auth, so it can't be checked from here);
#   5. prunes old images, caps the Docker build cache at 1 GB (it grew to 5 GB unpruned)
#      and keeps the newest KEEP_BACKUPS database backups.
# Requires SSH to trove-app.exe.xyz. A non-zero exit is a failed deploy.
set -euo pipefail

VM=trove-app.exe.xyz
APP_DIR=trove
CONTAINER=trove-trove-1
KEEP_BACKUPS=10
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

BRANCH=$(git rev-parse --abbrev-ref HEAD)
LABEL="${1:-$BRANCH}"
LABEL="${LABEL//[^A-Za-z0-9._-]/-}"
HEAD_SHA=$(git rev-parse --short HEAD)

echo "==> Deploying $BRANCH ($HEAD_SHA) to $VM"

if [ -n "$(git status --porcelain)" ]; then
  echo "error: uncommitted changes; the deploy ships the working tree. Commit or stash first." >&2
  exit 1
fi
git fetch -q origin
if ! git merge-base --is-ancestor origin/main HEAD; then
  echo "error: this branch is behind origin/main; deploying it would roll back merged work. Rebase first." >&2
  exit 1
fi

echo "==> Backing up the live database"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
ssh "$VM" bash -s "$STAMP" "$LABEL" "$CONTAINER" <<'REMOTE'
set -euo pipefail
STAMP=$1 LABEL=$2 CONTAINER=$3
mkdir -p ~/backups
if docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  docker exec "$CONTAINER" python3 -c "import sqlite3; s=sqlite3.connect('/data/trove.db'); d=sqlite3.connect('/tmp/backup.db'); s.backup(d); d.close()"
  docker cp "$CONTAINER:/tmp/backup.db" ~/backups/"trove-$STAMP-$LABEL.db"
  docker exec "$CONTAINER" rm -f /tmp/backup.db
  echo "   ~/backups/trove-$STAMP-$LABEL.db"
else
  echo "   container $CONTAINER isn't running; no backup taken"
fi
REMOTE

echo "==> Syncing the tree to $VM:~/$APP_DIR"
rsync -az --delete \
  --exclude .git --exclude .claude --exclude .env \
  --exclude backend/.venv --exclude frontend/node_modules --exclude frontend/dist \
  --exclude '*.db' --exclude '*.db-*' --exclude __pycache__ --exclude .pytest_cache \
  ./ "$VM:$APP_DIR/"

echo "==> Rebuilding and restarting the container"
ssh "$VM" "cd $APP_DIR && docker compose up -d --build"

echo "==> Waiting for /api/health"
for _ in $(seq 1 30); do
  if ssh "$VM" "curl -fsS http://localhost:8000/api/health" >/dev/null 2>&1; then
    echo "==> Pruning old images, build cache (keeps 1 GB) and backups (keeps the newest $KEEP_BACKUPS)"
    ssh "$VM" "docker image prune -f >/dev/null; docker builder prune -af --max-used-space 1gb >/dev/null; ls -1t ~/backups/trove-*.db 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f" || echo "   warning: prune failed; the deploy itself succeeded"
    echo "==> Deployed $HEAD_SHA: https://trove-app.exe.xyz"
    exit 0
  fi
  sleep 2
done
echo "error: /api/health didn't answer within 60s; see: ssh $VM docker logs --tail 100 $CONTAINER" >&2
exit 1
