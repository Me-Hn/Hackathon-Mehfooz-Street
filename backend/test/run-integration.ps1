param(
  [string]$Docker = 'docker',
  [string]$Context = 'default'
)

$ErrorActionPreference = 'Stop'
$dockerCli = (Get-Command $Docker -CommandType Application | Select-Object -First 1).Source
$oldPath = $env:Path
$oldDataUrl = $env:MEHFOOZ_SCENARIO_DATA_URL
$oldJwtKey = $env:MEHFOOZ_SCENARIO_JWT_SECRET
$env:Path = "$(Split-Path -Parent $dockerCli)$([IO.Path]::PathSeparator)$env:Path"

function Invoke-Docker {
  & $dockerCli --context $Context @args
  if ($LASTEXITCODE -ne 0) { throw "Docker $($args[0]) failed with exit code $LASTEXITCODE" }
}

$network = 'mehfooz-test-' + [guid]::NewGuid().ToString('N')
$pg = $null
$rest = $null
$networkCreated = $false
Push-Location -LiteralPath (Join-Path $PSScriptRoot '..')
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Backend build failed' }
  Invoke-Docker network create $network | Out-Null
  $networkCreated = $true
  $pg = Invoke-Docker run --rm --detach --network $network --network-alias mehfooz-db --env POSTGRES_HOST_AUTH_METHOD=trust postgis/postgis:16-3.5
  $ready = $false
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    & $dockerCli --context $Context exec $pg pg_isready --host=127.0.0.1 --username=postgres --quiet
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (!$ready) { throw 'PostgreSQL did not become ready' }

  Invoke-Docker exec $pg createdb --username=postgres --template=template0 mehfooz_scenario
  Invoke-Docker exec $pg mkdir -p /tmp/mehfooz-sql/migrations /tmp/mehfooz-sql/tests
  function Invoke-SqlFile([string]$file) {
    Invoke-Docker cp "supabase/$file" "${pg}:/tmp/mehfooz-sql/$file"
    Invoke-Docker exec $pg psql -X --username=postgres --dbname=mehfooz_scenario --set=ON_ERROR_STOP=1 --quiet --file="/tmp/mehfooz-sql/$file"
  }

  Invoke-Docker cp supabase/seed.sql "${pg}:/tmp/mehfooz-sql/seed.sql"
  Invoke-SqlFile 'tests/bootstrap.sql'
  Get-ChildItem -LiteralPath 'supabase/migrations' -File -Filter '20*.sql' | Sort-Object Name | ForEach-Object {
    Write-Output "Applying $($_.Name)"
    Invoke-SqlFile "migrations/$($_.Name)"
  }
  foreach ($name in @('database', 'authorization', 'reporting', 'duplicates', 'dispatch', 'tracking', 'handoff', 'moderation', 'donors', 'scenario-fixtures')) {
    Invoke-SqlFile "tests/$name.sql"
  }

  $testKey = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
  $restArgs = @(
    'run', '--rm', '--detach', '--network', $network, '--publish', '127.0.0.1::3000',
    '--env', 'PGRST_DB_URI=postgres://postgres@mehfooz-db:5432/mehfooz_scenario',
    '--env', 'PGRST_DB_SCHEMAS=public', '--env', 'PGRST_DB_ANON_ROLE=anon', '--env', "PGRST_JWT_SECRET=$testKey",
    'postgrest/postgrest:v12.2.12'
  )
  $rest = Invoke-Docker @restArgs
  $address = Invoke-Docker port $rest '3000/tcp'
  if ($address -notmatch '^127[.]0[.]0[.]1:[0-9]+$') { throw 'Could not locate loopback PostgREST port' }
  $env:MEHFOOZ_SCENARIO_DATA_URL = "http://$address"
  $env:MEHFOOZ_SCENARIO_JWT_SECRET = $testKey
  $ready = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $null = Invoke-WebRequest -Uri $env:MEHFOOZ_SCENARIO_DATA_URL -TimeoutSec 2
      $ready = $true
      break
    } catch {
      Start-Sleep -Milliseconds 250
    }
  }
  if (!$ready) { throw 'PostgREST did not become ready' }

  node test/scenario.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Full backend scenario failed' }
} finally {
  foreach ($container in @($rest, $pg)) {
    if ($container -match '^[0-9a-f]{64}$') {
      & $dockerCli --context $Context stop $container | Out-Null
    }
  }
  if ($networkCreated) {
    & $dockerCli --context $Context network rm $network | Out-Null
  }
  $env:MEHFOOZ_SCENARIO_DATA_URL = $oldDataUrl
  $env:MEHFOOZ_SCENARIO_JWT_SECRET = $oldJwtKey
  $env:Path = $oldPath
  Pop-Location
}
