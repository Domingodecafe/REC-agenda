@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE="
where node.exe >nul 2>&1 && set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not defined NODE_EXE (
  echo Nao encontrei o Node.js para abrir a Agenda REC.
  pause
  exit /b 1
)
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:8785/manifest.webmanifest; if (($r.Content | ConvertFrom-Json).id -ne '/agenda-rec-app') { exit 2 }; exit 0 } catch { exit 1 }"
if errorlevel 2 (
  echo A porta 8785 esta sendo usada por outro aplicativo.
  pause
  exit /b 1
)
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath $env:NODE_EXE -ArgumentList 'servir-rec.cjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
  powershell -NoProfile -Command "for($i=0;$i -lt 20;$i++){try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:8785/manifest.webmanifest; if (($r.Content | ConvertFrom-Json).id -eq '/agenda-rec-app') {exit 0} } catch {}; Start-Sleep -Milliseconds 150 }; exit 1"
  if errorlevel 1 (
    echo A Agenda REC nao iniciou. Verifique o Node.js e a porta 8785.
    pause
    exit /b 1
  )
)
start "" "http://127.0.0.1:8785/"