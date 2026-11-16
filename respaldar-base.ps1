param(
  [string]$Destino = "C:\respaldos"
)

$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot
$backend = Join-Path $raiz "backend"
$base = Join-Path $backend "data\panaderia.db"

if (-not (Test-Path $base)) {
  throw "No se encontro la base de datos: $base"
}

if (-not (Test-Path $Destino)) {
  New-Item -ItemType Directory -Force -Path $Destino | Out-Null
}

$fecha = Get-Date -Format "yyyyMMdd-HHmmss"
$archivo = Join-Path $Destino "panaderia-$fecha.db"

Push-Location $backend
try {
  node -e "const D=require('better-sqlite3');const d=new D('data/panaderia.db',{readonly:true});d.backup(process.argv[1]).then(()=>{console.log('Respaldo creado:',process.argv[1]);process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})" $archivo
  if ($LASTEXITCODE -ne 0) {
    throw "Fallo el respaldo de SQLite."
  }
} finally {
  Pop-Location
}

Get-ChildItem (Join-Path $Destino "panaderia-*.db") |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 30 |
  Remove-Item -Force

Write-Host "Respaldo listo: $archivo"
