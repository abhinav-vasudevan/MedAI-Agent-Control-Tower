@echo off
rem MED_AI Agent Control Tower - starts Ollama (if needed), backend and frontend.
rem Uses paths relative to this file, so it works from any folder (including
rem ones with spaces or "&" in the name).
cd /d "%~dp0"

curl -s http://127.0.0.1:11434/api/tags >nul 2>&1 || start "Ollama" /min ollama serve

start "MedAI Backend"  /D "%~dp0." cmd /k python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir backend
start "MedAI Frontend" /D "%~dp0frontend" cmd /k npm run dev

timeout /t 8 /nobreak >nul
start "" http://localhost:5173
