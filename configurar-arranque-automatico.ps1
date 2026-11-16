param(
  [string]$Proyecto = "C:\panaderia-pos",
  [string]$NombreTarea = "Panaderia POS"
)

$ErrorActionPreference = "Stop"

$esAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) {
  throw "Abre PowerShell como administrador y vuelve a ejecutar el script."
}

if (-not (Test-Path $Proyecto)) {
  throw "No existe la carpeta del proyecto: $Proyecto"
}

$backend = Join-Path $Proyecto "backend"
$entry = Join-Path $backend "dist\index.js"

if (-not (Test-Path $entry)) {
  throw "No existe $entry. Primero ejecuta: cd $Proyecto; npm run build"
}

if (-not (Test-Path (Join-Path $backend ".env"))) {
  Write-Warning "No existe backend\.env. Revisa la configuracion antes de reiniciar el equipo."
}

$node = (Get-Command node.exe -ErrorAction Stop).Source
if (-not $node) {
  throw "No se encontro node.exe. Instala Node.js 22 LTS y verifica que este en el PATH."
}

if ($node -notlike "*\Program Files\nodejs\node.exe") {
  Write-Warning "Node esta en $node. Para que la tarea funcione como SYSTEM, lo recomendable es instalar Node.js para todos los usuarios (C:\Program Files\nodejs)."
}

$action = New-ScheduledTaskAction -Execute $node -Argument "dist\index.js" -WorkingDirectory $backend
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = "PT30S"

$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $NombreTarea `
  -Action $action `
  -Trigger $trigger `
  -Principal $principal `
  -Settings $settings `
  -Description "Servidor Panaderia POS" `
  -Force | Out-Null

Write-Host ""
Write-Host "Tarea creada correctamente: $NombreTarea"
Write-Host "Programa:   $node"
Write-Host "Argumentos: dist\index.js"
Write-Host "Iniciar en: $backend"
Write-Host ""
Write-Host "Para probarla ahora:"
Write-Host "  1. Deten cualquier servidor manual que este usando el puerto 4000."
Write-Host "  2. Abre el Programador de tareas y ejecuta la tarea '$NombreTarea'."
Write-Host "  3. Verifica en el navegador: http://localhost:4000/api/salud"
Write-Host ""
Write-Host "Para ver el estado:"
Write-Host "  Get-ScheduledTask -TaskName '$NombreTarea' | Get-ScheduledTaskInfo"
Write-Host ""
Write-Host "Para eliminarla:"
Write-Host "  Unregister-ScheduledTask -TaskName '$NombreTarea' -Confirm:`$false"
