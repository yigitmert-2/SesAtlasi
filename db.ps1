$ErrorActionPreference='Stop'
$bin='C:\Program Files\PostgreSQL\18\bin'
if (!(Test-Path .atlasdb/PG_VERSION)) {
  $password=[guid]::NewGuid().ToString('N')
  if (Test-Path .env.local) { throw ".env.local mevcut, ayrı bir DATABASE_URL kullanın" }
  "DATABASE_URL=postgres://atlas:${password}@127.0.0.1:55439/postgres" | Set-Content .env.local -Encoding ascii
  $password | Set-Content setup.log -Encoding ascii
  try { & "$bin/initdb.exe" -D .atlasdb -U atlas --pwfile=setup.log -A scram-sha-256 -E UTF8 --locale=C } finally { Clear-Content setup.log }
  if ($LASTEXITCODE) {throw 'initdb'}
}
& "$bin/pg_ctl.exe" -D .atlasdb status
if ($LASTEXITCODE) { & "$bin/pg_ctl.exe" -D .atlasdb -l atlas.log -o "-p 55439 -h 127.0.0.1" start }



