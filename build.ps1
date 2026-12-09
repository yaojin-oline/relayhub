$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

Write-Host "Building RelayHub for Windows..." -ForegroundColor Cyan

# Model plaza is a copied New API React page, built into web/plaza-dist and
# embedded with go:embed. End users still receive a single binary.
if (Test-Path "web/plaza/package.json") {
  Write-Host "Building model plaza..." -ForegroundColor Cyan
  Push-Location "web/plaza"
  if (-not (Test-Path "node_modules")) { npm install --no-audit --no-fund }
  npm run build
  Pop-Location
}

$env:CGO_ENABLED = "0"
New-Item -ItemType Directory -Force -Path "dist" | Out-Null

go build -trimpath -ldflags "-s -w -H=windowsgui" -o "dist/RelayHub.exe" ./cmd/relayhub
go build -trimpath -ldflags "-s -w" -o "dist/relayhub-server.exe" ./cmd/relayhub

Write-Host ""
Write-Host "Done:" -ForegroundColor Green
Get-ChildItem "dist" | Select-Object Name, Length | Format-Table
Write-Host "Native window:  dist\RelayHub.exe"
Write-Host "Web server:     dist\relayhub-server.exe --web --addr 127.0.0.1:8787"
