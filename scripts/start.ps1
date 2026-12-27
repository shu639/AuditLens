param(
    [ValidateRange(1, 65535)][int]$Port = 8732,
    [switch]$SkipBuild,
    [switch]$AskDeepSeek
)
$ErrorActionPreference = "Stop"
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$serverKey = $env:DEEPSEEK_API_KEY
try {
    $env:DEEPSEEK_API_KEY = $null
    if (!(Test-Path .venv/Scripts/python.exe)) {
        uv venv --python 3.12
        if ($LASTEXITCODE) { throw "Python setup failed" }
    }
    uv pip install --python .venv/Scripts/python.exe -r backend/requirements.txt --system-certs
    if ($LASTEXITCODE) { throw "Backend dependency installation failed" }
    if (!$SkipBuild -or !(Test-Path frontend/out/index.html)) {
        if (!(Test-Path frontend/node_modules/.bin/next.cmd)) {
            npm.cmd --prefix frontend ci
            if ($LASTEXITCODE) { throw "Frontend dependency installation failed" }
        }
        npm.cmd --prefix frontend run build
        if ($LASTEXITCODE) { throw "Frontend build failed" }
    }
    if (!$env:LOCAL_ENCODER -and (Test-Path "$env:TEMP/fastembed_cache/models--Qdrant--bge-small-zh-v1.5") -and (Test-Path ".venv/Lib/site-packages/fastembed")) {
        $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
        $env:HF_HUB_OFFLINE="1"
    }
    if ($AskDeepSeek) {
        .venv/Scripts/python.exe -m backend.assistant --port $Port --open
    } else {
        $env:DEEPSEEK_API_KEY = $serverKey
        .venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port $Port
    }
    if ($LASTEXITCODE) { throw "AuditLens server stopped with an error" }
} finally {
    $env:DEEPSEEK_API_KEY = $serverKey
    Pop-Location
}
