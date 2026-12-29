#!/usr/bin/env bash
# Cross-platform macOS / Linux installer & launcher for Kirby Agents
set -euo pipefail

PORT="${KIRBY_AGENTS_PORT:-8793}"
DEMO=0
AGENTS=30

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --demo) DEMO=1; shift ;;
    --agents) AGENTS="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVER="$REPO_ROOT/server/server.mjs"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required." >&2
  exit 1
fi

LOG_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/kirby-agents"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/bridge-${PORT}.log"

ARGS=("$SERVER" "--port" "$PORT")
if [[ "$DEMO" -eq 1 ]]; then
  ARGS+=("--demo" "--agents" "$AGENTS")
fi

echo "Starting Kirby Agents on http://127.0.0.1:${PORT}/ ..."
nohup node "${ARGS[@]}" >"$LOG_FILE" 2>&1 &
PID=$!

for _ in $(seq 1 20); do
  sleep 0.25
  if curl -fsS "http://127.0.0.1:${PORT}/api/state" >/dev/null 2>&1; then
    echo "Kirby Agents is LIVE (PID ${PID}) -> http://127.0.0.1:${PORT}/"
    echo "Logs: ${LOG_FILE}"
    exit 0
  fi
done

echo "Error: Kirby Agents failed to respond. Inspect ${LOG_FILE}" >&2
exit 1
