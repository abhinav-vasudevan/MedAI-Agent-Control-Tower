#!/usr/bin/env bash
# MED_AI Agent Control Tower - starts Ollama (if needed), backend and frontend.
# macOS / Linux counterpart of start.bat. Ctrl+C stops everything.
set -e
cd "$(dirname "$0")"

PY=python3
command -v python3 >/dev/null 2>&1 || PY=python

if ! curl -s http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Starting Ollama..."
  ollama serve >/dev/null 2>&1 &
  sleep 3
fi

"$PY" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir backend &
BACKEND=$!
(cd frontend && npm run dev) &
FRONTEND=$!

trap 'kill $BACKEND $FRONTEND 2>/dev/null' EXIT INT TERM

sleep 6
URL=http://localhost:5173
if command -v open >/dev/null 2>&1; then open "$URL"
elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
fi

wait
