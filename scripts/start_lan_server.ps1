# Starts PostgreSQL + API + web admin for devices on the same local network.
# Nothing is published to the Internet: Cloudflare tunnels of an earlier run are closed.
# Console text has no Vietnamese accents because Windows PowerShell 5.1 reads
# files without a BOM as ANSI, like the other launchers in this repository.
param(
    [string] $ServerIp = '',
    [int] $BackendPort = $(if ($env:BACKEND_PORT) { [int] $env:BACKEND_PORT } else { 8000 }),
    [int] $WebPort = $(if ($env:WEB_PORT) { [int] $env:WEB_PORT } else { 3002 }),
    # Used by the elevated child process only.
    [switch] $FirewallOnly
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'server_launcher_common.ps1')

$lastIpPath = Join-Path $runtimeDir 'lan_server_ip.txt'
$firewallRulePrefix = 'Eco-loop Campus LAN'
# Private ranges instead of LocalSubnet: a school often keeps Wi-Fi and wired
# computers in different subnets, but the Internet must stay out.
$privateRanges = @('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'LocalSubnet')

function Test-PrivateAddress([string] $Address) {
    return $Address -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'
}

# Usable IPv4 addresses, best first: an adapter that reaches the router comes
# before one that does not, and a real network card before a VPN or WSL adapter.
function Get-LanCandidates {
    $routes = @{}
    foreach ($route in @(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue)) {
        $metric = [int] $route.RouteMetric + [int] $route.InterfaceMetric
        $index = [int] $route.InterfaceIndex
        if (-not $routes.ContainsKey($index) -or $metric -lt $routes[$index]) { $routes[$index] = $metric }
    }
    $adapters = @{}
    foreach ($adapter in @(Get-NetAdapter -ErrorAction SilentlyContinue)) { $adapters[[int] $adapter.ifIndex] = $adapter }

    return @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
        $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and
        $adapters.ContainsKey([int] $_.InterfaceIndex) -and $adapters[[int] $_.InterfaceIndex].Status -eq 'Up'
    } | ForEach-Object {
        $index = [int] $_.InterfaceIndex
        [pscustomobject]@{
            Address = $_.IPAddress
            Adapter = $_.InterfaceAlias
            IsDhcp = "$($_.PrefixOrigin)" -eq 'Dhcp'
            HasGateway = $routes.ContainsKey($index)
            IsHardware = [bool] $adapters[$index].HardwareInterface
            Metric = $(if ($routes.ContainsKey($index)) { $routes[$index] } else { [int]::MaxValue })
        }
    } | Sort-Object @{ Expression = 'HasGateway'; Descending = $true }, @{ Expression = 'IsHardware'; Descending = $true }, Metric)
}

function Select-LanAddress([object[]] $Candidates, [string] $Requested) {
    $list = ($Candidates | ForEach-Object { "  $($_.Address)  ($($_.Adapter))" }) -join "`n"
    if (-not [string]::IsNullOrWhiteSpace($Requested)) {
        $match = @($Candidates | Where-Object { $_.Address -eq $Requested.Trim() }) | Select-Object -First 1
        if ($match) { return $match }
        throw "May nay khong co dia chi IP $Requested. Cac dia chi dang co:`n$list"
    }
    # Without a gateway only a real network card is a safe guess.
    $best = @($Candidates | Where-Object { $_.HasGateway -or $_.IsHardware }) | Select-Object -First 1
    if ($best) { return $best }
    if ($Candidates.Count -gt 0) {
        throw "Khong chac dia chi nao la mang noi bo. Chay lai kem dia chi, vi du: start_lan_server.bat $($Candidates[0].Address)`n$list"
    }
    throw 'May nay chua ket noi mang. Hay noi Wi-Fi hoac day mang roi chay lai.'
}

function Test-IsAdministrator {
    $principal = [Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-FirewallRuleName([int] $Port) { return "$firewallRulePrefix $Port" }

function Get-MissingFirewallPorts([int[]] $Ports) {
    return @($Ports | Where-Object {
        -not (Get-NetFirewallRule -DisplayName (Get-FirewallRuleName $_) -ErrorAction SilentlyContinue |
            Where-Object { "$($_.Enabled)" -eq 'True' -and "$($_.Action)" -eq 'Allow' })
    })
}

function Add-LanFirewallRules([int[]] $Ports) {
    foreach ($port in Get-MissingFirewallPorts $Ports) {
        New-NetFirewallRule -DisplayName (Get-FirewallRuleName $port) -Direction Inbound -Action Allow `
            -Protocol TCP -LocalPort $port -RemoteAddress $privateRanges -Profile Any | Out-Null
    }
}

# Only this step needs Administrator, so the servers themselves run as the user.
function Open-LanFirewall([int[]] $Ports) {
    if (@(Get-MissingFirewallPorts $Ports).Count -eq 0) {
        Write-Ok "Firewall da mo port $($Ports -join ', ') cho mang noi bo."
        return
    }
    if (Test-IsAdministrator) {
        Add-LanFirewallRules $Ports
    }
    else {
        Write-Info 'Windows se hoi quyen Administrator de mo firewall. Hay bam Yes.'
        $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -FirewallOnly -BackendPort $BackendPort -WebPort $WebPort"
        try { Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -Verb RunAs -WindowStyle Hidden -Wait }
        catch { Write-Warn "Chua duoc cap quyen: $($_.Exception.Message)" }
    }
    if (@(Get-MissingFirewallPorts $Ports).Count -eq 0) {
        Write-Ok "Da mo firewall port $($Ports -join ', ') cho mang noi bo."
    }
    else {
        Write-Warn 'Firewall chua mo. Server van chay tren may nay, nhung may khac co the khong vao duoc.'
        Write-Warn 'Chay lai file nay va bam Yes khi Windows hoi quyen.'
    }
}

# A Block rule for python.exe or node.exe beats the port rule above. Windows adds
# one when somebody clicks Cancel on its "allow this app" question.
function Get-BlockedPrograms([int[]] $Ports, [string] $Adapter) {
    $programs = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $Ports -contains $_.LocalPort } |
        ForEach-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Path } |
        Where-Object { $_ } | Select-Object -Unique)
    if ($programs.Count -eq 0) { return @() }
    $category = "$((Get-NetConnectionProfile -InterfaceAlias $Adapter -ErrorAction SilentlyContinue).NetworkCategory)"
    $firewallProfile = $(if ($category -eq 'DomainAuthenticated') { 'Domain' } elseif ($category) { $category } else { 'Public' })

    return @(Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
        Where-Object { $programs -contains [Environment]::ExpandEnvironmentVariables("$($_.Program)") } |
        Where-Object {
            $rule = $_ | Get-NetFirewallRule -ErrorAction SilentlyContinue
            $rule -and "$($rule.Enabled)" -eq 'True' -and "$($rule.Direction)" -eq 'Inbound' -and "$($rule.Action)" -eq 'Block' -and
                ("$($rule.Profile)" -eq 'Any' -or "$($rule.Profile)" -match $firewallProfile)
        } | ForEach-Object { $_.Program } | Select-Object -Unique)
}

function Write-FirewallState([int[]] $Ports, [string] $Adapter) {
    $blocked = @(Get-BlockedPrograms $Ports $Adapter)
    $closed = @(Get-MissingFirewallPorts $Ports)
    if ($blocked.Count -gt 0) {
        Write-Warn "Windows Firewall dang CHAN: $($blocked -join ', ')"
        Write-Warn 'May khac se khong vao duoc. Mo "Allow an app through Windows Firewall" va cho phep chuong trinh nay.'
    }
    if ($closed.Count -gt 0) {
        Write-Warn "Firewall chua mo port $($closed -join ', '). May khac co the khong vao duoc."
        Write-Warn 'Chay lai file nay va bam Yes khi Windows hoi quyen.'
    }
    if ($blocked.Count -eq 0 -and $closed.Count -eq 0) { Write-Ok 'Firewall da mo, khong co luat nao chan server.' }
}

function Start-LanServer {
    $ports = @($BackendPort, $WebPort)
    New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null

    Write-Title '[1/6] Tim dia chi mang noi bo'
    $candidates = @(Get-LanCandidates)
    $previousIp = $(if (Test-Path -LiteralPath $lastIpPath) { "$(Get-Content -LiteralPath $lastIpPath -Raw)".Trim() } else { '' })
    # Keep the address of the last run while this computer still has it: the phone
    # app was built with it.
    if (-not $ServerIp -and $previousIp -and @($candidates | Where-Object { $_.Address -eq $previousIp }).Count -gt 0) { $ServerIp = $previousIp }
    $lan = Select-LanAddress $candidates $ServerIp
    $ip = $lan.Address
    $apiUrl = "http://${ip}:$BackendPort"
    $webUrl = "http://${ip}:$WebPort"
    Write-Ok "Dia chi server: $ip ($($lan.Adapter))"
    if (-not (Test-PrivateAddress $ip)) {
        Write-Warn 'Day khong phai dia chi mang noi bo thong thuong. Neu sai, chay lai kem dia chi dung: start_lan_server.bat 192.168.x.x'
    }

    # Inherited by the server windows started below.
    $env:BACKEND_HOST = '0.0.0.0'
    $env:WEB_HOST = '0.0.0.0'
    $env:BACKEND_PORT = "$BackendPort"
    $env:WEB_PORT = "$WebPort"
    $env:REACT_APP_API_URL = $apiUrl
    $origins = @($webUrl, "http://127.0.0.1:$WebPort", "http://localhost:$WebPort") + @("$env:CORS_ORIGINS" -split ',')
    $env:CORS_ORIGINS = @($origins | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique) -join ','
    $env:ECOLOOP_TUNNEL = '0'

    Write-Title '[2/6] Kiem tra Python, Node.js, PostgreSQL'
    # Runs in this process so that a PATH updated by an installer reaches the server windows.
    & (Join-Path $PSScriptRoot 'ensure_windows_runtime.ps1') -Mode all -WithPostgres

    Write-Title '[3/6] Mo firewall cho mang noi bo'
    Open-LanFirewall $ports

    Write-Title '[4/6] Chuan bi database'
    Stop-OldServer $ports
    Initialize-ServerDatabase $ports 'ai trong mang nay cung mo duoc trang dang nhap.'

    Write-Title '[5/6] Khoi dong API va web'
    Write-Info 'Lan dau co the mat 10-20 phut de tai thu vien. Dung dong hai cua so moi mo.'
    Write-Info 'Neu Windows hoi co cho phep Python hoac Node.js dung mang khong, hay bam Allow.'
    $backendTitle = 'Eco-loop Campus LAN API'
    $webTitle = 'Eco-loop Campus LAN Web'
    $backendWindow = Start-ServerWindow $backendTitle 'start_backend.bat'
    $webWindow = Start-ServerWindow $webTitle 'start_frontend.bat'
    # Asking through the LAN address also proves that the servers do not listen on 127.0.0.1 only.
    Wait-ForUrl "$apiUrl/api/health/db" '"status"\s*:\s*"ok"' 2700 $backendWindow $backendTitle
    Write-Ok 'API da san sang.'
    Wait-ForUrl "$webUrl/" '<div id="root"' 1800 $webWindow $webTitle
    Write-Ok 'Web da san sang.'

    Write-Title '[6/6] Kiem tra duong vao tu may khac'
    Write-FirewallState $ports $lan.Adapter

    if ($previousIp -and $previousIp -ne $ip) {
        Write-Warn "Dia chi server da doi tu $previousIp sang $ip."
        Write-Warn 'App dien thoai build voi dia chi cu se khong ket noi duoc.'
    }
    Set-Content -LiteralPath $lastIpPath -Value $ip -Encoding ASCII

    Write-Host ''
    Write-Host '==================================================='
    Write-Host ' SERVER DANG CHAY TRONG MANG NOI BO' -ForegroundColor Green
    Write-Host " Web quan tri : $webUrl"
    Write-Host " API cho app  : $apiUrl"
    Write-Host '==================================================='
    Write-Host "Build app dien thoai: build_apk_from_api.bat $apiUrl"
    if ($lan.IsDhcp) {
        Write-Host "Dia chi $ip do router cap nen co the doi. Hay dat IP co dinh cho may nay de khong phai build lai app."
    }
    Write-Host 'De server tiep tuc chay: giu mo hai cua so "LAN API", "LAN Web" va khong cho may Sleep.'
    Write-Host 'Server nay khong mo ra Internet.'
}

# Lets the tests load the functions without starting anything.
if ($MyInvocation.InvocationName -eq '.') { return }

try {
    if ($FirewallOnly) { Add-LanFirewallRules @($BackendPort, $WebPort) }
    else { Start-LanServer }
    exit 0
}
catch {
    Write-Host ''
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
