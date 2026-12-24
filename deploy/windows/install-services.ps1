# Run as Administrator from C:\rebar-erp after the build. Needs nssm.exe and node.exe on PATH.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$node = (Get-Command node).Source
New-Item -ItemType Directory -Force "$root\logs" | Out-Null

function Install-ErpService($name, $dir, $exe, $arguments) {
  nssm install $name $exe
  if ($LASTEXITCODE -ne 0) { throw "Could not install $name (already installed? nssm remove $name confirm)" }
  nssm set $name AppDirectory $dir
  nssm set $name AppParameters $arguments
  nssm set $name AppStdout "$root\logs\$name.log"
  nssm set $name AppStderr "$root\logs\$name.log"
  nssm set $name AppRotateFiles 1
  nssm set $name AppRotateOnline 1
  nssm set $name AppRotateBytes 10485760
  nssm set $name Start SERVICE_AUTO_START
  nssm start $name
}

Install-ErpService 'RebarApp' "$root\.next\standalone" $node "--env-file=`"$root\.env`" server.js"
Install-ErpService 'RebarGateway' "$root\services\device-gateway" $node "--env-file=`"$root\gateway.env`" --import tsx src/server.ts"
$python = "$root\services\ocr-worker\.venv\Scripts\python.exe"
if (Test-Path $python) {
  Install-ErpService 'RebarOcr' "$root\services\ocr-worker" $python '-m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8090 --no-access-log'
  nssm set RebarOcr AppEnvironmentExtra "OCR_WORKER_TOKEN=$env:OCR_WORKER_TOKEN" "OCR_MODELS_DIR=$root\models"
  nssm restart RebarOcr
}
# The sync worker runs inside RebarApp; no separate service is needed.
