# Functions shared by start_lan_server.ps1 and start_domain_server.ps1.
# Dot-source this file: it only defines names and starts nothing.
# Console text has no Vietnamese accents because Windows PowerShell 5.1 reads
# files without a BOM as ANSI, like the other launchers in this repository.

$projectDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$runtimeDir = Join-Path $projectDir '.runtime'
$databaseUrlPath = Join-Path $runtimeDir 'DATABASE_URL.txt'
$cloudflared = Join-Path $projectDir 'scripts\tools\cloudflared.exe'
# Relative, so the project folder may be moved and may contain Vietnamese letters.
$tunnelConfigFile = '.runtime\cloudflare\config.yml'

function Write-Info([string] $Message) { Write-Host "[INFO] $Message" }
function Write-Ok([string] $Message) { Write-Host "[OK] $Message" -ForegroundColor Green }
function Write-Warn([string] $Message) { Write-Host "[WARN] $Message" -ForegroundColor Yellow }
function Write-Title([string] $Message) { Write-Host ''; Write-Host $Message -ForegroundColor Cyan }

function Invoke-ChildScript([string] $Path, [string[]] $Arguments, [string] $ErrorMessage) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Path @Arguments | Out-Host
    if ($LASTEXITCODE -ne 0) { throw $ErrorMessage }
}

function Get-PsqlPath {
    $command = Get-Command 'psql.exe' -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    # The same two folders as Find-PostgresBin in init_local_postgres.ps1.
    $found = Get-ChildItem -Path "$env:ProgramFiles\PostgreSQL\*\bin\psql.exe", "${env:ProgramFiles(x86)}\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue |
        Sort-Object { [int] ($_.Directory.Parent.Name -replace '[^\d]', '') } -Descending | Select-Object -First 1
    if ($found) { return $found.FullName }
    throw 'Khong tim thay psql.exe. Hay cai PostgreSQL roi chay lai.'
}

function Get-ActiveAdminCount {
    $psql = Get-PsqlPath
    $databaseUrl = (Get-Content -LiteralPath $databaseUrlPath -Raw).Trim()
    $output = & $psql -tA -v ON_ERROR_STOP=1 -c "select count(*) from users where role = 'admin' and status = 'active'" $databaseUrl
    if ($LASTEXITCODE -ne 0) { throw 'Khong doc duoc danh sach tai khoan trong database.' }
    return [int] ("$output".Trim())
}

function ConvertTo-PlainText([Security.SecureString] $Secure) {
    return (New-Object System.Management.Automation.PSCredential 'x', $Secure).GetNetworkCredential().Password
}

function Test-AdminEmail([string] $Email) { return $Email -match '^[^@\s"]+@[^@\s"]+\.[^@\s"]+$' }

function Read-NewPassword {
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
        $password = ConvertTo-PlainText (Read-Host 'Mat khau (it nhat 8 ky tu, khong hien khi go)' -AsSecureString)
        if ($password.Length -lt 8) { Write-Warn 'Mat khau can it nhat 8 ky tu.'; continue }
        if ($password -ceq (ConvertTo-PlainText (Read-Host 'Go lai mat khau' -AsSecureString))) { return $password }
        Write-Warn 'Hai lan go khong giong nhau.'
    }
    throw 'Chua dat duoc mat khau. Hay chay lai file nay.'
}

# Never falls back to a default password: this server is reachable by others.
function Read-AdminAccount {
    $email = "$env:ADMIN_EMAIL".Trim()
    $password = "$env:ADMIN_PASSWORD"
    if ($email -or $password) {
        if (-not (Test-AdminEmail $email)) { throw 'ADMIN_EMAIL khong dung dang ten@truong.edu.vn.' }
        if ($password.Length -lt 8) { throw 'ADMIN_PASSWORD can it nhat 8 ky tu.' }
    }
    else {
        Write-Info 'Database chua co quan tri vien. Hay tao tai khoan dau tien.'
        do {
            $email = "$(Read-Host 'Email quan tri vien')".Trim()
            $valid = Test-AdminEmail $email
            if (-not $valid) { Write-Warn 'Email khong dung dang ten@truong.edu.vn.' }
        } until ($valid)
        $password = Read-NewPassword
    }
    $name = $(if ($env:ADMIN_NAME) { $env:ADMIN_NAME } else { 'Eco-loop Admin' })
    return [pscustomobject]@{ Email = $email; Name = $name; Password = $password }
}

# The batch file pauses on an error. The window closes after that key press, which
# tells Wait-ForUrl to stop waiting.
function Start-ServerWindow([string] $Title, [string] $BatchFile) {
    return Start-Process -FilePath 'cmd.exe' -ArgumentList "/c title $Title & call .\$BatchFile" -WorkingDirectory $projectDir -PassThru
}

function Wait-ForUrl([string] $Url, [string] $ExpectedText, [int] $TimeoutSeconds, $Window, [string] $WindowTitle) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $nextNotice = 30
    while ($clock.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
            if ("$($response.Content)" -match $ExpectedText) { return }
        }
        catch { }
        if ($Window.HasExited) { throw "Cua so '$WindowTitle' da bi dong truoc khi server san sang." }
        if ($clock.Elapsed.TotalSeconds -ge $nextNotice) {
            Write-Info "Van dang doi '$WindowTitle' ($([int] $clock.Elapsed.TotalSeconds) giay). Neu cua so do bao [ERROR], xem loi roi bam mot phim de dong no."
            $nextNotice += 30
        }
        Start-Sleep -Seconds 1
    }
    throw "Server chua san sang sau $TimeoutSeconds giay: $Url. Xem loi trong cua so '$WindowTitle'."
}

# True when the port is free, after closing an old server of this project that used it.
function Clear-ProjectPort([int] $Port) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'release_ecoloop_port.ps1') -Port $Port -Name 'Eco-loop Campus' -ProjectDir $projectDir | Out-Null
    return $LASTEXITCODE -eq 0
}

# Closes the window made by Start-ServerWindow for the server on this port. The server
# itself is stopped afterwards; its window would stay at "Press any key".
function Close-ServerWindow([int] $Port) {
    $id = (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
    for ($level = 0; $id -and $level -lt 4; $level++) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue
        if ("$($process.CommandLine)" -match '/c title Eco-loop Campus .* & call \.\\start_(backend|frontend)\.bat') {
            Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
            return
        }
        $id = $process.ParentProcessId
    }
}

# Closes what the last run left open: the tunnels of this project that lead to these
# ports, then the servers of the domain launcher. Other cloudflared processes stay untouched.
function Stop-OldServer([int[]] $Ports) {
    foreach ($process in @(Get-CimInstance Win32_Process -Filter "Name = 'cloudflared.exe'" -ErrorAction SilentlyContinue)) {
        $commandLine = "$($process.CommandLine)"
        if ("$($process.ExecutablePath)" -ne $cloudflared) { continue }
        if (-not $commandLine.Contains($tunnelConfigFile) -and $commandLine -notmatch "--url \S+:($($Ports -join '|'))\b") { continue }
        # The window first, otherwise it stays open without a tunnel.
        $window = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ParentProcessId)" -ErrorAction SilentlyContinue
        if ($window -and $window.Name -in 'cmd.exe', 'powershell.exe' -and "$($window.CommandLine)" -match "$([regex]::Escape($tunnelConfigFile))|run_cloudflared_tunnel\.ps1") {
            Stop-Process -Id $window.ProcessId -Force -ErrorAction SilentlyContinue
        }
        Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Info 'Da dong duong vao tu Internet cua lan chay truoc.'
    }
    # The domain launcher may have used another port than the usual one.
    $oldConfig = Get-Content -LiteralPath (Join-Path $projectDir $tunnelConfigFile) -Raw -ErrorAction SilentlyContinue
    $oldPorts = @([regex]::Matches("$oldConfig", 'http://127\.0\.0\.1:(\d+)') | ForEach-Object { [int] $_.Groups[1].Value })
    foreach ($port in @($Ports + $oldPorts | Select-Object -Unique)) { Close-ServerWindow $port }
    foreach ($port in $oldPorts) { Clear-ProjectPort $port | Out-Null }
}

# Frees the two ports, applies the schema and makes sure that an administrator exists.
function Initialize-ServerDatabase([int[]] $Ports, [string] $Exposure) {
    # Set in Windows for another program, this would make the server use that database
    # instead of the one prepared here.
    if ($env:DATABASE_URL) {
        Write-Info 'Windows co san bien DATABASE_URL. Server nay bo qua bien do va dung database rieng cua Eco-loop Campus.'
        Remove-Item Env:DATABASE_URL
    }
    foreach ($port in $Ports) {
        Invoke-ChildScript (Join-Path $PSScriptRoot 'release_ecoloop_port.ps1') @('-Port', "$port", '-Name', 'Eco-loop Campus', '-ProjectDir', $projectDir) `
            "Port $port dang ban. Dong cua so server cu (hoac ung dung khac dang dung port nay) roi chay lai."
    }
    Invoke-ChildScript (Join-Path $projectDir 'backend\local_db\init_local_postgres.ps1') @() 'Chuan bi PostgreSQL that bai. Xem dong bao loi ngay phia tren.'
    if ((Get-ActiveAdminCount) -gt 0) {
        Write-Ok 'Database da co quan tri vien. Giu nguyen tai khoan va mat khau.'
        if ($Exposure) { Write-Warn "Neu tai khoan do con dung mat khau mac dinh ghi trong README, hay doi ngay: $Exposure" }
    }
    else {
        $admin = Read-AdminAccount
        & (Join-Path $PSScriptRoot 'bootstrap_local_admin.ps1') -Email $admin.Email -Name $admin.Name -Password $admin.Password | Out-Host
        if ((Get-ActiveAdminCount) -eq 0) { throw 'Chua tao duoc tai khoan quan tri vien.' }
        Write-Ok "Da tao quan tri vien $($admin.Email)."
    }
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
