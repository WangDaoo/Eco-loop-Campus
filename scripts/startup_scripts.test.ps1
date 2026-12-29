$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '..')

function Read-RepoFile([string] $relativePath) {
    Get-Content -LiteralPath (Join-Path $root $relativePath) -Raw
}

function Assert-Contains([string] $content, [string] $needle, [string] $message) {
    if (-not $content.Contains($needle)) {
        throw $message
    }
}

function Assert-NotContains([string] $content, [string] $needle, [string] $message) {
    if ($content.Contains($needle)) {
        throw $message
    }
}

$backendBat = Read-RepoFile 'start_backend.bat'
$frontendBat = Read-RepoFile 'start_frontend.bat'
$serverSetupBat = Read-RepoFile 'setup_server_full.bat'
$nativeBootstrapScript = Read-RepoFile 'scripts\bootstrap_local_admin.ps1'
$publicReleaseBat = Read-RepoFile 'setup_public_release.bat'
$buildApkFromApiBat = Read-RepoFile 'build_apk_from_api.bat'
$laptopBat = Read-RepoFile 'scripts\start_laptop_server.bat'
$cleanupUtehyDemoBat = Read-RepoFile 'scripts\cleanup_utehy_demo_data.bat'
$seedBaseDataBat = Read-RepoFile 'scripts\seed_base_data.bat'
$portScript = Read-RepoFile 'scripts\release_ecoloop_port.ps1'
$initPostgresScript = Read-RepoFile 'backend\local_db\init_local_postgres.ps1'
$dockerCompose = Read-RepoFile 'docker-compose.yml'
$dockerEnvExample = Read-RepoFile '.env.docker.example'
$gitignore = Read-RepoFile '.gitignore'

Assert-Contains $backendBat 'ensure_windows_runtime.ps1' 'start_backend.bat must verify/install runtime dependencies.'
Assert-Contains $backendBat 'init_local_postgres.ps1' 'start_backend.bat must initialize/check local PostgreSQL before serving.'
Assert-Contains $backendBat '/api/health/db' 'start_backend.bat must expose the PostgreSQL health check URL.'
Assert-Contains $backendBat 'run_cloudflared_tunnel.ps1' 'start_backend.bat must open a public Cloudflare tunnel.'
Assert-Contains $backendBat 'api_public_url.txt' 'start_backend.bat must publish the API tunnel URL for frontend builds.'
Assert-Contains $backendBat 'release_ecoloop_port.ps1' 'start_backend.bat must release stale Eco-loop backend processes before binding port 8000.'

Assert-Contains $frontendBat 'ensure_windows_runtime.ps1' 'start_frontend.bat must verify/install Node and cloudflared.'
Assert-Contains $frontendBat 'api_public_url.txt' 'start_frontend.bat must read the backend public URL when available.'
Assert-Contains $frontendBat 'web_public_url.txt' 'start_frontend.bat must write the web public URL.'
Assert-Contains $frontendBat 'npm run build' 'start_frontend.bat must build the production web before serving public.'
Assert-Contains $frontendBat 'serve_cra_build.js' 'start_frontend.bat must serve the production build.'
Assert-Contains $frontendBat 'release_ecoloop_port.ps1' 'start_frontend.bat must release stale Eco-loop web processes before binding the web port.'
Assert-Contains $frontendBat 'set "WEB_PORT=3002"' 'start_frontend.bat must default web to port 3002 because 3000 is commonly occupied by desktop tools.'
Assert-Contains $frontendBat 'set "BUILD_PATH=.build-public-' 'start_frontend.bat must build each public web release in a fresh CRA build directory.'
Assert-Contains $frontendBat 'set "WEB_BUILD_DIR=' 'start_frontend.bat must serve the fresh build directory instead of the locked default build folder.'
Assert-Contains $frontendBat 'WEB_BUILD_DIR%\index.html' 'start_frontend.bat must verify the fresh build output before serving it.'
if ($frontendBat.IndexOf('release_ecoloop_port.ps1', [StringComparison]::OrdinalIgnoreCase) -gt $frontendBat.IndexOf('npm run build', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'start_frontend.bat must release stale web processes before npm run build so Windows does not keep generated build files open.'
}
if ($frontendBat.IndexOf('BUILD_PATH=', [StringComparison]::OrdinalIgnoreCase) -gt $frontendBat.IndexOf('npm run build', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'start_frontend.bat must set BUILD_PATH before npm run build.'
}
Assert-Contains (Read-RepoFile 'scripts\serve_cra_build.js') 'process.env.WEB_PORT || 3002' 'serve_cra_build.js must default web to port 3002 when launched directly.'

Assert-Contains $serverSetupBat '-WithPostgres' 'setup_server_full.bat must install/check native PostgreSQL instead of Docker.'
Assert-Contains $serverSetupBat 'start_backend.bat' 'setup_server_full.bat must launch the native FastAPI backend.'
Assert-Contains $serverSetupBat 'start_frontend.bat' 'setup_server_full.bat must launch the native web frontend.'
Assert-Contains $serverSetupBat 'release_ecoloop_port.ps1' 'setup_server_full.bat must clear stale project port listeners before relaunching services.'
Assert-Contains $serverSetupBat 'bootstrap_local_admin.ps1' 'setup_server_full.bat must bootstrap admin against native PostgreSQL.'
Assert-Contains $serverSetupBat 'api_public_url.txt' 'setup_server_full.bat must wait for native backend public API URL.'
Assert-Contains $serverSetupBat 'New-NetFirewallRule' 'setup_server_full.bat must open backend/web firewall ports when run as admin.'
Assert-Contains $serverSetupBat '/api/health/db' 'setup_server_full.bat must verify backend database health.'
Assert-Contains $serverSetupBat 'Get-NetIPAddress' 'setup_server_full.bat must print LAN IPs for mobile/web clients.'
Assert-Contains $serverSetupBat 'set "WEB_PORT=3002"' 'setup_server_full.bat must default web to port 3002 before opening the public tunnel.'
Assert-Contains $serverSetupBat 'LocalPort %WEB_PORT%' 'setup_server_full.bat must open firewall for the configured web port, not a hard-coded 3000.'
if ($serverSetupBat.Contains('docker compose') -or $serverSetupBat.Contains('-WithDocker')) {
    throw 'setup_server_full.bat must not require Docker after switching to native server mode.'
}

Assert-Contains $nativeBootstrapScript 'DATABASE_URL.txt' 'bootstrap_local_admin.ps1 must read the native PostgreSQL runtime database URL.'
Assert-Contains $nativeBootstrapScript 'bootstrap_admin.sql' 'bootstrap_local_admin.ps1 must apply the existing admin bootstrap SQL.'
Assert-Contains $nativeBootstrapScript 'pbkdf2_sha256' 'bootstrap_local_admin.ps1 must hash the admin password before storing it.'
Assert-Contains $nativeBootstrapScript 'Invoke-PsqlBootstrap' 'bootstrap_local_admin.ps1 must run psql through a checked helper.'
Assert-Contains $nativeBootstrapScript '& $Psql -v ON_ERROR_STOP=1 `' 'bootstrap_local_admin.ps1 must pass psql variables before the connection string so old psql does not ignore them.'
Assert-Contains $nativeBootstrapScript '$LASTEXITCODE -ne 0' 'bootstrap_local_admin.ps1 must fail when psql fails instead of printing OK.'
Assert-Contains $nativeBootstrapScript 'Bootstrap admin native PostgreSQL that bai.' 'bootstrap_local_admin.ps1 must report failed admin bootstrap clearly.'

Assert-Contains $publicReleaseBat 'start_backend.bat' 'setup_public_release.bat must start the backend and API public tunnel.'
Assert-Contains $publicReleaseBat 'api_public_url.txt' 'setup_public_release.bat must wait for the API public URL before building clients.'
Assert-Contains $publicReleaseBat 'REACT_APP_API_URL' 'setup_public_release.bat must build the web admin with the public API URL.'
Assert-Contains $publicReleaseBat 'SETUP_BUILD_APK' 'setup_public_release.bat must allow public web/API setup on laptops without Android Studio.'
Assert-Contains $publicReleaseBat ':skip_apk_build' 'setup_public_release.bat must skip APK build when Android SDK is unavailable.'
Assert-Contains $publicReleaseBat 'EXPO_PUBLIC_API_URL' 'setup_public_release.bat must write the public API URL into the mobile build env.'
Assert-Contains $publicReleaseBat 'gradlew.bat assembleRelease' 'setup_public_release.bat must build the Android release APK.'
Assert-Contains $publicReleaseBat ':app:createBundleReleaseJsAndAssets --rerun-tasks' 'setup_public_release.bat must force the Expo release JS bundle to include the latest public API URL.'
Assert-Contains $publicReleaseBat 'dist\ecoloop-campus-mobile-release.apk' 'setup_public_release.bat must copy the release APK to the shared dist path.'
Assert-Contains $publicReleaseBat 'start_frontend.bat' 'setup_public_release.bat must start the public web tunnel after the web build uses the API URL.'
Assert-Contains $publicReleaseBat 'set "WEB_PORT=3002"' 'setup_public_release.bat must default web to port 3002 before public release.'
Assert-Contains $publicReleaseBat 'subst' 'setup_public_release.bat must build Android through an ASCII subst path for Unicode project folders.'
Assert-Contains $publicReleaseBat 'System.Text.UTF8Encoding]::new($false)' 'setup_public_release.bat must write .env files without UTF-8 BOM so Expo reads the first key.'
Assert-Contains $publicReleaseBat 'PUBLIC_WAIT_SECONDS=900' 'setup_public_release.bat must wait long enough for release builds before timing out public URLs.'
Assert-Contains $publicReleaseBat '%API_PUBLIC_URL%/api/health/db' 'setup_public_release.bat must verify the public API tunnel before building clients.'
Assert-Contains $publicReleaseBat '%WEB_PUBLIC_URL%/' 'setup_public_release.bat must verify the public web tunnel before reporting it.'

Assert-Contains $buildApkFromApiBat 'set /p "API_URL=Nhap API backend public: "' 'build_apk_from_api.bat must let the user enter a backend API URL interactively.'
Assert-Contains $buildApkFromApiBat 'EXPO_PUBLIC_API_URL' 'build_apk_from_api.bat must embed the backend API URL into the mobile release build.'
Assert-Contains $buildApkFromApiBat ':app:createBundleReleaseJsAndAssets --rerun-tasks --no-daemon' 'build_apk_from_api.bat must force the Expo release JS bundle to include the latest backend API URL.'
Assert-Contains $buildApkFromApiBat 'assembleRelease --no-daemon' 'build_apk_from_api.bat must build the Android release APK.'
Assert-Contains $buildApkFromApiBat 'ecoloop-campus-mobile-release.apk' 'build_apk_from_api.bat must copy the release APK to the shared dist path.'
Assert-Contains $buildApkFromApiBat 'certutil.exe -hashfile' 'build_apk_from_api.bat must write a SHA256 checksum for the APK.'
Assert-Contains $buildApkFromApiBat 'app_icon.png' 'build_apk_from_api.bat must use the project app icon asset.'
Assert-Contains $buildApkFromApiBat 'prepare_android_icon.ps1' 'build_apk_from_api.bat must generate Android launcher icons from the project app icon.'

Assert-Contains $laptopBat 'start_backend.bat' 'start_laptop_server.bat must launch the public backend script.'
Assert-Contains $laptopBat 'api_public_url.txt' 'start_laptop_server.bat must wait for API public URL before web startup.'
Assert-Contains $laptopBat 'start_frontend.bat' 'start_laptop_server.bat must launch the public frontend script.'
Assert-Contains $laptopBat 'http://127.0.0.1:3002' 'start_laptop_server.bat must print the new web port 3002.'

Assert-Contains $cleanupUtehyDemoBat 'init_local_postgres.ps1' 'cleanup_utehy_demo_data.bat must apply the latest schema before deleting seeded rows.'
Assert-Contains $cleanupUtehyDemoBat 'cleanup_utehy_demo_data.py' 'cleanup_utehy_demo_data.bat must run the UTEHY cleanup script.'

Assert-Contains $seedBaseDataBat 'init_local_postgres.ps1' 'seed_base_data.bat must apply the latest schema before seeding base data.'
Assert-Contains $seedBaseDataBat 'seed_waste_types_and_missions.py' 'seed_base_data.bat must restore waste types and weekly missions.'
Assert-Contains $seedBaseDataBat 'seed_point_rules.py' 'seed_base_data.bat must restore point rules.'
Assert-Contains $seedBaseDataBat 'seed_reward_catalog.py' 'seed_base_data.bat must restore old reward categories and products.'
Assert-Contains $seedBaseDataBat 'cleanup_test_data_and_mojibake.py" --apply' 'seed_base_data.bat must repair known mojibake after schema/init before restoring base catalog data.'

Assert-Contains $dockerCompose '${WEB_PORT:-3002}:3000' 'docker-compose.yml must expose the web host port as 3002 by default.'
Assert-Contains $dockerEnvExample 'WEB_PORT=3002' '.env.docker.example must default web to port 3002.'
Assert-Contains $dockerEnvExample 'http://127.0.0.1:3002' '.env.docker.example must allow the native web origin on port 3002.'

Assert-Contains $portScript 'Get-NetTCPConnection' 'release_ecoloop_port.ps1 must inspect listeners through Get-NetTCPConnection.'
Assert-Contains $portScript 'Win32_Process' 'release_ecoloop_port.ps1 must inspect process command lines before killing.'
Assert-Contains $portScript 'serve_cra_build.js' 'release_ecoloop_port.ps1 must identify the project web server.'
Assert-Contains $portScript 'uvicorn app:app' 'release_ecoloop_port.ps1 must identify the project backend server.'
Assert-Contains $portScript 'Stop-Process' 'release_ecoloop_port.ps1 must stop stale project processes.'
Assert-Contains $portScript 'belongs to another process' 'release_ecoloop_port.ps1 must fail clearly when another application owns the port.'
Assert-Contains $portScript 'Normalize-ProjectDir' 'release_ecoloop_port.ps1 must normalize project paths passed from .bat launchers.'
Assert-Contains $portScript 'Trim('' "' 'release_ecoloop_port.ps1 must strip quotes that can be appended to trailing-backslash paths on old Windows.'
Assert-Contains $portScript 'GetInvalidPathChars' 'release_ecoloop_port.ps1 must reject still-invalid project paths with a clear error.'

$ensureScript = Read-RepoFile 'scripts\ensure_windows_runtime.ps1'
Assert-Contains $ensureScript 'OpenJS.NodeJS.LTS' 'ensure script must be able to install Node.js LTS via winget.'
Assert-Contains $ensureScript 'Python.Python.3.10' 'ensure script must be able to install Python 3.10 via winget.'
Assert-Contains $ensureScript 'python-3.10.11-amd64.exe' 'ensure script must download Python 3.10 directly when winget is unavailable.'
Assert-Contains $ensureScript 'www.python.org' 'ensure script must use the official Python installer fallback.'
Assert-Contains $ensureScript 'Start-Process -FilePath $pythonInstallerPath' 'ensure script must invoke the downloaded Python installer without relying on py launcher.'
Assert-Contains $ensureScript '$ErrorActionPreference = ''Continue''' 'Test-Python310 must prevent py launcher stderr from aborting setup on old PowerShell.'
Assert-Contains $ensureScript 'PostgreSQL 15' 'ensure script must install native PostgreSQL for old Windows server mode.'
Assert-Contains $ensureScript 'postgresql-15.19-1-windows-x64.exe' 'ensure script must use a stable native PostgreSQL installer fallback.'
Assert-Contains $ensureScript 'postgres_password.txt' 'ensure script must save the PostgreSQL superuser password for init_local_postgres.ps1.'
Assert-Contains $ensureScript '[int]($_.Name -replace' 'ensure script must sort PostgreSQL major version folders without System.Version parse errors.'
Assert-Contains $initPostgresScript '[int]($_.Name -replace' 'init_local_postgres.ps1 must sort PostgreSQL major version folders without System.Version parse errors.'
Assert-Contains $initPostgresScript '$OutputEncoding = New-Object System.Text.UTF8Encoding' 'init_local_postgres.ps1 must pipe Vietnamese SQL text to psql as UTF-8.'
Assert-Contains $initPostgresScript 'Read-PostgresSuperPassword' 'init_local_postgres.ps1 must recover when postgres_password.txt is missing on machines with existing PostgreSQL.'
Assert-Contains $initPostgresScript 'SETUP_POSTGRES_PASSWORD' 'init_local_postgres.ps1 must accept SETUP_POSTGRES_PASSWORD for unattended setup.'
Assert-Contains $initPostgresScript '-AsSecureString' 'init_local_postgres.ps1 must prompt securely for the existing postgres password when the runtime password file is missing.'
Assert-Contains $initPostgresScript 'postgres_password.txt da duoc tao' 'init_local_postgres.ps1 must save the supplied PostgreSQL superuser password for future runs.'
Assert-Contains $initPostgresScript 'Test-PostgresSuperPassword' 'init_local_postgres.ps1 must validate the postgres password before saving or using it.'
Assert-Contains $initPostgresScript 'Mat khau PostgreSQL user postgres khong dung' 'init_local_postgres.ps1 must report a wrong postgres password clearly.'
Assert-Contains $initPostgresScript 'Invoke-ExternalChecked' 'init_local_postgres.ps1 must stop immediately when psql or createdb fails.'
Assert-Contains $initPostgresScript '$LASTEXITCODE -ne 0' 'init_local_postgres.ps1 must check external command exit codes.'
Assert-Contains $initPostgresScript '$previousPreference = $ErrorActionPreference' 'init_local_postgres.ps1 must preserve ErrorActionPreference around native psql calls.'
Assert-Contains $initPostgresScript '$ErrorActionPreference = "Continue"' 'init_local_postgres.ps1 must allow native psql stderr so password failures become LASTEXITCODE checks.'
Assert-Contains $initPostgresScript '$ErrorActionPreference = $previousPreference' 'init_local_postgres.ps1 must restore ErrorActionPreference after native psql calls.'
Assert-NotContains $initPostgresScript 'File nay duoc tao khi cai PostgreSQL lan dau' 'init_local_postgres.ps1 must not fail immediately when the PostgreSQL password file is missing.'
Assert-Contains $ensureScript 'Docker.DockerDesktop' 'ensure script must be able to install Docker Desktop via winget.'
Assert-Contains $ensureScript 'Docker Desktop Installer.exe' 'ensure script must download Docker Desktop directly when winget is unavailable.'
Assert-Contains $ensureScript 'desktop.docker.com' 'ensure script must use Docker official direct installer fallback.'
Assert-Contains $ensureScript "install', '--user'" 'ensure script must use the documented Docker Desktop per-user installer command.'
Assert-Contains $ensureScript '$process.ExitCode -eq 2' 'ensure script must treat Docker Desktop installer exit code 2 as a follow-up/restart state, not a crash.'
Assert-Contains $ensureScript 'Start-Process -FilePath $dockerInstallerPath' 'ensure script must tell users how to open the downloaded Docker installer if silent install fails.'
Assert-Contains $ensureScript 'commandlinetools-win-15859902_latest.zip' 'ensure script must install Android command-line tools without Android Studio.'
Assert-Contains $ensureScript 'platforms;android-34' 'ensure script must install the Android platform used by the mobile project.'
Assert-Contains $ensureScript 'build-tools;34.0.0' 'ensure script must install the Android build tools used by the mobile project.'
Assert-Contains $ensureScript 'Temurin.17.JDK' 'ensure script must install JDK 17 for Android builds.'
Assert-Contains $ensureScript 'api.adoptium.net' 'ensure script must download JDK 17 directly when winget is unavailable.'
Assert-Contains $ensureScript 'Test-JavaForAndroid' 'ensure script must validate Java without letting java -version stderr abort old PowerShell.'
Assert-Contains $ensureScript '$javaPreference = $ErrorActionPreference' 'ensure script must preserve ErrorActionPreference around java -version.'
Assert-Contains $ensureScript '$ErrorActionPreference = "Continue"' 'ensure script must allow java -version stderr on old PowerShell.'
Assert-Contains $ensureScript 'Invoke-NativeCommandTolerant' 'ensure script must run noisy native tools through a stderr-tolerant helper on old PowerShell.'
Assert-Contains $ensureScript 'Chap nhan Android SDK licenses that bai.' 'ensure script must check sdkmanager license exit code instead of failing on stderr warnings.'
Assert-Contains $ensureScript 'Cai Android SDK packages that bai.' 'ensure script must check sdkmanager package install exit code instead of failing on stderr warnings.'
Assert-Contains $ensureScript 'cmd /c "for /l %i in (1,1,40) do @echo y" | & $sdkManager --licenses' 'ensure script must still pipe license acceptance into sdkmanager.'
Assert-Contains $ensureScript 'cloudflared-windows-amd64.exe' 'ensure script must download cloudflared for Windows x64.'

$rngScripts = @(
    'scripts\ensure_windows_runtime.ps1',
    'scripts\bootstrap_local_admin.ps1',
    'backend\local_db\init_local_postgres.ps1',
    'scripts\docker_bootstrap_admin.ps1'
)
foreach ($rngScript in $rngScripts) {
    $content = Read-RepoFile $rngScript
    if ($content.Contains('RandomNumberGenerator]::Fill')) {
        throw "$rngScript must use RandomNumberGenerator.Create().GetBytes() for old Windows PowerShell/.NET compatibility."
    }
    Assert-Contains $content 'RandomNumberGenerator]::Create()' "$rngScript must use the old-compatible RandomNumberGenerator.Create() API."
}

$tunnelScript = Read-RepoFile 'scripts\run_cloudflared_tunnel.ps1'
Assert-Contains $tunnelScript 'trycloudflare' 'tunnel script must parse quick tunnel public URLs.'
Assert-Contains $tunnelScript 'OutFile' 'tunnel script must write the public URL to a file.'
Assert-Contains $tunnelScript "`$ErrorActionPreference = 'Continue'" 'tunnel script must not fail on cloudflared informational stderr output.'
Assert-Contains $tunnelScript "[string] `$CloudflaredPath = ''" 'tunnel script must not use PSScriptRoot inside param defaults.'
Assert-Contains $tunnelScript '[string]::IsNullOrWhiteSpace($CloudflaredPath)' 'tunnel script must resolve the bundled cloudflared path after param binding.'

$lanBat = Read-RepoFile 'start_lan_server.bat'
$lanScript = Read-RepoFile 'scripts\start_lan_server.ps1'
Assert-Contains $lanBat 'scripts\start_lan_server.ps1' 'start_lan_server.bat must launch the LAN server script.'
Assert-Contains $lanScript "`$env:ECOLOOP_TUNNEL = '0'" 'start_lan_server.ps1 must not publish the LAN server to the Internet.'
Assert-Contains $lanScript '$env:CORS_ORIGINS' 'start_lan_server.ps1 must allow the LAN web origin.'
Assert-Contains $lanScript '-RemoteAddress $privateRanges' 'start_lan_server.ps1 must open the firewall for private networks only.'
$defaultAdminPassword = [regex]::Match($serverSetupBat, '"%ADMIN_PASSWORD%"=="" set "ADMIN_PASSWORD=([^"]+)"').Groups[1].Value
if (-not $defaultAdminPassword -or $lanScript.Contains($defaultAdminPassword)) {
    throw 'start_lan_server.ps1 must not fall back to the default admin password.'
}
Assert-NotContains $serverSetupBat 'ECOLOOP_TUNNEL' 'setup_server_full.bat must keep opening the public tunnels.'
Assert-Contains $ensureScript "`$env:ECOLOOP_TUNNEL -ne '0'" 'ensure script must not download cloudflared for a LAN-only server.'
Assert-Contains $ensureScript 'Sync-NewPostgresPassword $postgresBin $password' 'ensure script must replace the default password left by the winget PostgreSQL install.'
foreach ($line in ($backendBat + "`n" + $frontendBat) -split "`r?`n" | Where-Object { $_ -match 'run_cloudflared_tunnel\.ps1|Dang mo (API|web) public tunnel|public URL se hien' }) {
    if (-not $line.StartsWith('if not "%ECOLOOP_TUNNEL%"=="0" ')) {
        throw 'start_backend.bat and start_frontend.bat must skip the tunnel when ECOLOOP_TUNNEL=0.'
    }
}

foreach ($line in ($backendBat + "`n" + $frontendBat) -split "`r?`n") {
    # A folder such as "Eco-loop-Campus-main (1)" would close the if-block early.
    if ($line -match '^\s+echo %\w+_DIR%') { throw "A path printed inside an if-block must be quoted: $line" }
}
# Load the functions only: dot-sourcing the script starts nothing.
. (Join-Path $PSScriptRoot 'start_lan_server.ps1')
function New-Candidate([string] $address, [bool] $hasGateway, [bool] $isHardware) {
    [pscustomobject]@{ Address = $address; Adapter = 'test'; HasGateway = $hasGateway; IsHardware = $isHardware }
}
$lanCard = New-Candidate '192.168.1.20' $true $true
$virtualCard = New-Candidate '172.24.192.1' $false $false
if ((Select-LanAddress @($lanCard, $virtualCard) '').Address -ne '192.168.1.20') { throw 'Select-LanAddress must pick the best candidate.' }
if ((Select-LanAddress @($lanCard, $virtualCard) '172.24.192.1').Address -ne '172.24.192.1') { throw 'Select-LanAddress must respect the requested address.' }
foreach ($case in @(@{ List = @($lanCard); Ip = '10.0.0.9' }, @{ List = @($virtualCard); Ip = '' }, @{ List = @(); Ip = '' })) {
    $failed = $false
    try { Select-LanAddress $case.List $case.Ip | Out-Null } catch { $failed = $true }
    if (-not $failed) { throw 'Select-LanAddress must refuse an unknown or uncertain address.' }
}
foreach ($address in '10.1.2.3', '172.16.0.1', '172.31.9.9', '192.168.0.5') { if (-not (Test-PrivateAddress $address)) { throw "$address is a private address." } }
foreach ($address in '8.8.8.8', '172.32.0.1', '100.113.56.81') { if (Test-PrivateAddress $address) { throw "$address is not a private address." } }
# PostgreSQL may be installed in "Program Files (x86)" only, without being in PATH.
$savedPath = $env:Path; $savedProgramFiles = $env:ProgramFiles; $savedProgramFilesX86 = ${env:ProgramFiles(x86)}
$fakeRoot = Join-Path ([IO.Path]::GetTempPath()) "ecoloop-psql-$PID"
try {
    New-Item -ItemType Directory -Force -Path "$fakeRoot\x86\PostgreSQL\15\bin", "$fakeRoot\x64" | Out-Null
    Set-Content -LiteralPath "$fakeRoot\x86\PostgreSQL\15\bin\psql.exe" -Value 'fake'
    $env:Path = "$env:SystemRoot\System32"
    $env:ProgramFiles = "$fakeRoot\x64"
    ${env:ProgramFiles(x86)} = "$fakeRoot\x86"
    if (-not (Get-PsqlPath).EndsWith('\PostgreSQL\15\bin\psql.exe')) { throw 'Get-PsqlPath must find PostgreSQL in Program Files (x86).' }
}
finally {
    $env:Path = $savedPath; $env:ProgramFiles = $savedProgramFiles; ${env:ProgramFiles(x86)} = $savedProgramFilesX86
    Remove-Item -LiteralPath $fakeRoot -Recurse -Force -ErrorAction SilentlyContinue
}
# Replace the two firewall queries, so the message is tested without reading this computer's rules.
function Get-BlockedPrograms { $script:fakeBlocked }
function Get-MissingFirewallPorts { $script:fakeMissing }
foreach ($case in @(
        @{ Blocked = @(); Missing = @(); Ok = $true },
        @{ Blocked = @(); Missing = @(8000); Ok = $false },
        @{ Blocked = @('node.exe'); Missing = @(); Ok = $false })) {
    $script:fakeBlocked = $case.Blocked
    $script:fakeMissing = $case.Missing
    $message = (Write-FirewallState @(8000, 3002) 'test' 6>&1 | Out-String)
    if ($message.Contains('[OK]') -ne $case.Ok) { throw "Write-FirewallState reported the wrong firewall state: $message" }
}

$domainBat = Read-RepoFile 'start_domain_server.bat'
$domainScript = Read-RepoFile 'scripts\start_domain_server.ps1'
$passwordCheck = Read-RepoFile 'backend\local_db\check_default_passwords.py'
Assert-Contains $domainBat 'scripts\start_domain_server.ps1' 'start_domain_server.bat must launch the domain server script.'
Assert-Contains $domainScript "`$env:ECOLOOP_TUNNEL = '0'" 'start_domain_server.ps1 must not open temporary tunnels as well.'
Assert-Contains $domainScript "`$env:BACKEND_HOST = '127.0.0.1'" 'start_domain_server.ps1 must serve the API through the tunnel only.'
Assert-NotContains $domainScript $defaultAdminPassword 'start_domain_server.ps1 must not fall back to the default admin password.'
Assert-Contains $passwordCheck "`"$defaultAdminPassword`"" 'check_default_passwords.py must know the default password of setup_server_full.bat.'
if ($domainScript.IndexOf("    Confirm-NoDefaultPassword`r") -gt $domainScript.IndexOf('    Start-Tunnel $settings')) { throw 'The default password check must run before the tunnel opens.' }

. (Join-Path $PSScriptRoot 'start_domain_server.ps1')
foreach ($case in @(@('https://Example.com/path?x', 'example.com'), @('EXAMPLE.COM.', 'example.com'), @('a b.com', ''), @('1.2.3.4', ''), @('localhost', ''), @('', ''))) {
    if ((ConvertTo-HostName $case[0]) -ne $case[1]) { throw "ConvertTo-HostName read '$($case[0])' wrongly." }
}
foreach ($case in @(@('eco', 'eco.example.com'), @('eco.example.com', 'eco.example.com'), @('a.b.example.com', ''), @('eco.other.com', ''), @('eco.notexample.com', ''))) {
    if ((Resolve-PublicHost $case[0] 'example.com') -ne $case[1]) { throw "Resolve-PublicHost read '$($case[0])' wrongly." }
}
if (-not (Test-CloudflareZone ([pscustomobject]@{ NameServers = @('a.ns.cloudflare.com', 'b.ns.cloudflare.com') }))) { throw 'Test-CloudflareZone must accept Cloudflare name servers.' }
if (Test-CloudflareZone ([pscustomobject]@{ NameServers = @('a.ns.cloudflare.com', 'ns1.registrar.vn') })) { throw 'Test-CloudflareZone must refuse mixed name servers.' }
if (Test-CloudflareZone $null) { throw 'Test-CloudflareZone must refuse an unknown domain.' }

$savedDomain = [pscustomobject]@{ Domain = 'example.com'; WebHost = 'eco.example.com'; ApiHost = 'eco-api.example.com'; TunnelId = '11111111-2222-3333-4444-555555555555'; CredentialsFile = 'x.json' }
$Domain = ''; $WebHost = ''; $ApiHost = ''
# Every way to ask for the saved addresses again must keep the tunnel that serves them.
$savedCustom = [pscustomobject]@{ Domain = 'example.com'; WebHost = 'web.example.com'; ApiHost = 'api.example.com'; TunnelId = 'custom-id'; CredentialsFile = 'y.json' }
function Confirm-CloudflareDomain([string] $Name) { return 'example.com' }
foreach ($case in @(
        @('', '', '', $savedDomain), @('example.com', '', '', $savedDomain), @('https://EXAMPLE.com/', 'eco', 'eco-api', $savedDomain),
        @('', 'eco.example.com', '', $savedDomain), @('example.com', '', '', $savedCustom), @('web.example.com', '', '', $savedCustom))) {
    $Domain = $case[0]; $WebHost = $case[1]; $ApiHost = $case[2]
    $again = Select-DomainSettings $case[3]
    if ($again.TunnelId -ne $case[3].TunnelId -or $again.CredentialsFile -ne $case[3].CredentialsFile -or $again.WebHost -ne $case[3].WebHost) { throw "A later run with '$Domain' '$WebHost' '$ApiHost' lost the saved tunnel." }
}
$Domain = ''; $WebHost = ''; $ApiHost = ''
$WebHost = 'eco2'
$changed = Select-DomainSettings $savedDomain
if ($changed.WebHost -ne 'eco2.example.com' -or $changed.ApiHost -ne 'eco-api.example.com') { throw 'Changing one address must keep the other one.' }
if ($changed.TunnelId) { throw 'A new address must be registered on Cloudflare first.' }
$WebHost = 'eco-api'
$failed = $false
try { Select-DomainSettings $savedDomain | Out-Null } catch { $failed = $true }
if (-not $failed) { throw 'The web and the API must not share one address.' }

$tunnelConfig = Get-TunnelConfig $savedDomain 8010 3012
Assert-Contains $tunnelConfig 'path: ^/(docs|redoc|openapi\.json|db/health|chat)(/|$)' 'The tunnel must hide the API pages that have no login.'
Assert-Contains $tunnelConfig 'service: http://127.0.0.1:8010' 'The tunnel must reach the API port.'
Assert-Contains $tunnelConfig 'service: http://127.0.0.1:3012' 'The tunnel must reach the web port.'
if (-not $tunnelConfig.TrimEnd().EndsWith('- service: http_status:404')) { throw 'The tunnel must refuse every other host name.' }

# Replace cloudflared and the keyboard, so the DNS answers are tested without an account.
function Invoke-Cloudflared([string[]] $Arguments) {
    $script:fakeCalls += , $Arguments
    if ($script:fakeTaken -contains $Arguments[-1] -and $Arguments -notcontains '--overwrite-dns') {
        return [pscustomobject]@{ ExitCode = 1; Text = 'code: 1003, reason: An A, AAAA, or CNAME record with that host already exists.' }
    }
    return [pscustomobject]@{ ExitCode = 0; Text = "INF Added CNAME $($Arguments[-1])$script:fakeSuffix which will route to this tunnel" }
}
function Read-Host { $script:fakeAnswer }
foreach ($case in @(
        @{ Taken = @(); Suffix = ''; Answer = ''; Expected = 'eco.example.com'; Calls = 1 },
        @{ Taken = @(); Suffix = '.other.com'; Answer = ''; Expected = ''; Calls = 1 },
        @{ Taken = @('eco.example.com'); Suffix = ''; Answer = ''; Expected = ''; Calls = 1 },
        @{ Taken = @('eco.example.com'); Suffix = ''; Answer = 'eco2'; Expected = 'eco2.example.com'; Calls = 2 },
        @{ Taken = @('eco.example.com'); Suffix = ''; Answer = 'GHI DE'; Expected = 'eco.example.com'; Calls = 2 },
        @{ Taken = @('eco.example.com'); Suffix = ''; Answer = 'eco-api'; Expected = ''; Calls = 5 })) {
    $script:fakeCalls = @(); $script:fakeTaken = $case.Taken; $script:fakeSuffix = $case.Suffix; $script:fakeAnswer = $case.Answer
    $used = ''
    try { $used = Add-DnsRoute 'tunnel' 'eco.example.com' 'example.com' 'eco-api.example.com' 6>$null } catch { }
    if ($used -ne $case.Expected -or $script:fakeCalls.Count -ne $case.Calls) { throw "Add-DnsRoute handled this case wrongly: $($case | ConvertTo-Json -Compress)" }
    if ($case.Answer -ne 'GHI DE' -and @($script:fakeCalls | Where-Object { $_ -contains '--overwrite-dns' }).Count -gt 0) { throw 'Add-DnsRoute must not replace a DNS record without the typed confirmation.' }
}

# A DATABASE_URL that Windows holds for another program must not reach the server windows.
$savedDatabaseUrl = $env:DATABASE_URL
function Invoke-ChildScript { }
function Get-ActiveAdminCount { 1 }
$env:DATABASE_URL = 'postgresql://other-program'
Initialize-ServerDatabase @(8000) '' 6>$null
if ($env:DATABASE_URL) { throw 'The launchers must ignore a DATABASE_URL of another program.' }
$env:DATABASE_URL = $savedDatabaseUrl

# The web server must survive the broken addresses that Internet scanners send.
if (Get-Command 'node.exe' -ErrorAction SilentlyContinue) {
    $fakeRoot = Join-Path ([IO.Path]::GetTempPath()) "ecoloop-web-$PID"
    $savedEnvironment = @($env:WEB_BUILD_DIR, $env:WEB_HOST, $env:WEB_PORT)
    $webServer = $null
    try {
        New-Item -ItemType Directory -Force -Path "$fakeRoot\build", "$fakeRoot\build-other" | Out-Null
        Set-Content -LiteralPath "$fakeRoot\build\index.html" -Value 'home page'
        Set-Content -LiteralPath "$fakeRoot\build-other\secret.txt" -Value 'secret'
        $env:WEB_BUILD_DIR = "$fakeRoot\build"; $env:WEB_HOST = '127.0.0.1'; $env:WEB_PORT = "$(Get-FreePort)"
        $webServer = Start-Process -FilePath 'node.exe' -ArgumentList "`"$(Join-Path $PSScriptRoot 'serve_cra_build.js')`"" -WindowStyle Hidden -PassThru
        function Get-WebAnswer([string] $path, [string] $scheme) {
            for ($attempt = 0; $attempt -lt 50; $attempt++) {
                $client = New-Object Net.Sockets.TcpClient
                try {
                    $client.Connect('127.0.0.1', [int] $env:WEB_PORT)
                    $bytes = [Text.Encoding]::ASCII.GetBytes("GET $path HTTP/1.1`r`nHost: eco.example.com`r`nX-Forwarded-Proto: $scheme`r`nConnection: close`r`n`r`n")
                    $client.GetStream().Write($bytes, 0, $bytes.Length)
                    return (New-Object IO.StreamReader $client.GetStream()).ReadToEnd()
                }
                catch { Start-Sleep -Milliseconds 200 }
                finally { $client.Dispose() }
            }
            throw 'The web server did not answer.'
        }
        foreach ($path in '/%', '/%E0%A4%A', '/..%2fbuild-other%2fsecret.txt', '/%00') {
            $answer = Get-WebAnswer $path 'https'
            if (-not $answer.StartsWith('HTTP/1.1 403')) { throw "The web server must refuse ${path}: $answer" }
        }
        Assert-Contains (Get-WebAnswer '/students' 'https') 'home page' 'The web server must keep answering after a broken address.'
        Assert-Contains (Get-WebAnswer '/students?x=1' 'http') 'Location: https://eco.example.com/students?x=1' 'The web server must move plain http visitors to https.'
    }
    finally {
        if ($webServer) { Stop-Process -Id $webServer.Id -Force -ErrorAction SilentlyContinue; $webServer.WaitForExit() }
        $env:WEB_BUILD_DIR, $env:WEB_HOST, $env:WEB_PORT = $savedEnvironment
        Remove-Item -LiteralPath $fakeRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Assert-Contains $gitignore '.runtime/' '.gitignore must ignore generated public URL runtime files.'

Write-Host 'startup script checks passed'
