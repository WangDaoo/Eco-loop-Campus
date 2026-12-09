param([string]$DatabaseUrl=$env:TEST_DATABASE_URL)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$pythonPath=Join-Path $projectRoot '.runtime/backend-venv/Scripts/python.exe'
if (-not $DatabaseUrl) { throw 'Set TEST_DATABASE_URL to a dedicated database named ecoloop_p4_pilot_test.' }
$env:TEST_DATABASE_URL=$DatabaseUrl
Push-Location $projectRoot
try {
@'
import os,psycopg
with psycopg.connect(os.environ['TEST_DATABASE_URL']) as c:
    name=c.execute('select current_database()').fetchone()[0]
    if name!='ecoloop_p4_pilot_test':raise SystemExit('Refusing drill outside the dedicated ecoloop_p4_pilot_test database.')
print('Dedicated synthetic drill database verified. Test fixtures replace only this database data.')
'@ | & $pythonPath -
    if ($LASTEXITCODE -ne 0) { throw 'Pilot drill database guard failed.' }
    & $pythonPath -u -m pytest backend/test_inventory_work_postgres.py backend/test_e2e_role_sync.py -q --tb=short --junitxml=.runtime/p4-pilot-drill.xml
    if ($LASTEXITCODE -ne 0) { throw 'Pilot drill failed; see .runtime/p4-pilot-drill.xml.' }
    Write-Output 'Synthetic drill passed. Physical stock sign-off and five operating days remain human acceptance steps.'
} finally { Pop-Location }
