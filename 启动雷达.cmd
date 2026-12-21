@echo off
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:4173/state').then(r=>r.json()).then(d=>process.exit(Array.isArray(d.rows)?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" http://127.0.0.1:4173/
  exit /b
)
start "" /b node -e "setTimeout(()=>fetch('http://127.0.0.1:4173/state').then(r=>r.json()).then(d=>{if(Array.isArray(d.rows)) require('child_process').exec('start http://127.0.0.1:4173/')}).catch(()=>{}),1200)"
node server.mjs
if errorlevel 1 pause
