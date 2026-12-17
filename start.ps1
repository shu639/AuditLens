$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path .venv/Scripts/python.exe)) {
    uv venv --python 3.12
    uv pip install -r requirements.txt --system-certs
    if ($LASTEXITCODE) {throw "Dependency installation failed"}
}
.venv/Scripts/python.exe -c "import pyzipper"
if ($LASTEXITCODE) {uv pip install -r requirements.txt --system-certs}
if (!(Test-Path out/index.html)) {
    npm.cmd ci
    npm.cmd run build
    if ($LASTEXITCODE) {throw "Frontend build failed"}
}
if ((Test-Path "$env:TEMP/fastembed_cache/models--Qdrant--bge-small-zh-v1.5") -and (Test-Path ".venv/Lib/site-packages/fastembed")) {
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    $env:HF_HUB_OFFLINE="1"
}
.venv/Scripts/python.exe -m uvicorn main:app --host 127.0.0.1 --port 8732
