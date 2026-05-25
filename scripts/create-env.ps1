# Crea .env desde .env.example si no existe
$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $root ".env"
$example = Join-Path $root ".env.example"

if (Test-Path $envFile) {
  Write-Host ".env ya existe en $envFile"
  exit 0
}

Copy-Item $example $envFile
Write-Host "Creado $envFile"
Write-Host "Edita el archivo y pega VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY desde Supabase → Settings → API"
