Write-Host "Starting Enivac ERP Backend (port 8000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\backend'; .\.venv\Scripts\uvicorn.exe main:app --reload --port 8000"

Write-Host "Starting Enivac ERP Frontend (port 3000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\frontend'; npm run dev"

Write-Host "Enivac ERP is starting! Open http://localhost:3000 in your browser." -ForegroundColor Green
