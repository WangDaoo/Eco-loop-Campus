# Publishes the web admin and the API on your own domain through a named Cloudflare
# tunnel. The addresses never change, so the phone app is built only once.
# Console text has no Vietnamese accents because Windows PowerShell 5.1 reads
# files without a BOM as ANSI, like the other launchers in this repository.
param(
    [string] $Domain = '',
    [string] $WebHost = '',
    [string] $ApiHost = '',
    [int] $BackendPort = $(if ($env:BACKEND_PORT) { [int] $env:BACKEND_PORT } else { 8000 }),
    [int] $WebPort = $(if ($env:WEB_PORT) { [int] $env:WEB_PORT } else { 3002 })
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'server_launcher_common.ps1')

$cloudflareDir = Join-Path $runtimeDir 'cloudflare'
$settingsPath = Join-Path $cloudflareDir 'domain.json'
# The account certificate can manage every tunnel of the account. It lives here only
# while the tunnel is being created, and never in the user's own .cloudflared folder.
$loginHome = Join-Path $cloudflareDir 'login'
$certificatePath = Join-Path $loginHome '.cloudflared\cert.pem'

# "https://Example.com/path" becomes "example.com". Returns '' for an invalid name.
function ConvertTo-HostName([string] $Text) {
    $name = $Text.Trim(" `"'").ToLowerInvariant() -replace '^[a-z]+://', '' -replace '[/?#:].*$', ''
    try { $name = (New-Object Globalization.IdnMapping).GetAscii($name.Trim('.')) } catch { return '' }
    if ($name -notmatch '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$') { return '' }
    return $name
}

# Accepts "eco" or "eco.example.com". The free Cloudflare certificate covers the
# domain and one level below it, so "a.b.example.com" would show a security error.
function Resolve-PublicHost([string] $Text, [string] $DomainName) {
    $name = $Text.Trim()
    if ($name -and $name -notmatch '\.') { $name = "$name.$DomainName" }
    $name = ConvertTo-HostName $name
    if ($name -eq $DomainName) { return $name }
    if (-not $name.EndsWith(".$DomainName")) { return '' }
    if ($name.Substring(0, $name.Length - $DomainName.Length - 1).Contains('.')) { return '' }
    return $name
}

# The domain that owns $Name and its name servers; $null when DNS gives no answer.
function Get-DnsZone([string] $Name) {
    $labels = $Name.Split('.')
    for ($i = 0; $i -lt $labels.Count - 1; $i++) {
        $zone = $labels[$i..($labels.Count - 1)] -join '.'
        # A public resolver first: the one of this network may still know old name servers.
        foreach ($options in @(@{ Server = '1.1.1.1' }, @{ })) {
            try {
                $servers = @(Resolve-DnsName -Name $zone -Type NS -DnsOnly -ErrorAction Stop @options |
                    Where-Object { "$($_.Type)" -eq 'NS' -and $_.Name -eq $zone } | ForEach-Object { "$($_.NameHost)".ToLowerInvariant() })
                if ($servers.Count -gt 0) { return [pscustomobject]@{ Zone = $zone; NameServers = $servers } }
            }
            catch { }
        }
    }
    return $null
}

function Test-CloudflareZone($Zone) {
    return $null -ne $Zone -and @($Zone.NameServers | Where-Object { $_ -notlike '*.ns.cloudflare.com' }).Count -eq 0
}

# Returns the root domain to use, or stops with the steps that are still missing.
function Confirm-CloudflareDomain([string] $Name) {
    $zone = Get-DnsZone $Name
    if (Test-CloudflareZone $zone) {
        if ($zone.Zone -ne $Name) { Write-Info "Ten mien goc cua $Name la $($zone.Zone)." }
        return $zone.Zone
    }
    if ($null -eq $zone) { Write-Warn "Khong doc duoc thong tin DNS cua $Name. Kiem tra lai chinh ta va ket noi mang." }
    elseif ($zone.Zone -ne $Name) { Write-Warn "Khong tim thay ten mien $Name. Ban da mua ten mien nay chua?" }
    else { Write-Warn "$Name chua dung Cloudflare. No dang dung: $($zone.NameServers -join ', ')" }
    Write-Host 'Viec can lam truoc, chi mot lan:'
    Write-Host '  1. Vao https://dash.cloudflare.com, tao tai khoan mien phi, bam "Add a domain" va nhap ten mien.'
    Write-Host '  2. Chep hai nameserver Cloudflare dua cho vao trang quan ly o noi ban mua ten mien.'
    Write-Host '  3. Cho Cloudflare bao "Active" (thuong vai phut, co khi vai gio) roi chay lai file nay.'
    if ((Read-Host 'Neu ten mien nay DA "Active" trong Cloudflare, go TIEP. Neu chua, bam Enter de dung') -ne 'TIEP') {
        throw "Ten mien $Name chua san sang tren Cloudflare."
    }
    return $Name
}

function Read-SavedSettings {
    try { $saved = Get-Content -LiteralPath $settingsPath -Raw -ErrorAction Stop | ConvertFrom-Json } catch { return $null }
    foreach ($field in 'Domain', 'WebHost', 'ApiHost', 'TunnelId', 'CredentialsFile') {
        if (-not $saved.$field) { return $null }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $cloudflareDir $saved.CredentialsFile))) { return $null }
    return $saved
}

function Read-PublicHost([string] $Question, [string] $Default, [string] $DomainName) {
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
        $text = "$(Read-Host "$Question [Enter = $Default]")".Trim()
        if (-not $text) { return $Default }
        $name = Resolve-PublicHost $text $DomainName
        if ($name) { return $name }
        Write-Warn "Hay go dang ten.$DomainName (chi mot cap truoc ten mien goc)."
    }
    throw 'Chua chon duoc dia chi.'
}

# The three names to serve. Without arguments the names of the last run are kept.
function Select-DomainSettings($Saved) {
    if (-not $Domain -and -not $WebHost -and -not $ApiHost -and $Saved) { return $Saved }

    $typed = -not $Domain -and -not $Saved
    $name = $(if ($Domain) { $Domain } elseif ($Saved) { $Saved.Domain } else { Read-Host 'Ten mien cua ban (vi du truonghoc.com)' })
    $rootDomain = ConvertTo-HostName $name
    if (-not $rootDomain) { throw "Ten mien khong hop le: '$name'. Vi du dung: truonghoc.com" }

    if (-not $Saved -or $Saved.Domain -ne $rootDomain) { $rootDomain = Confirm-CloudflareDomain $rootDomain }
    $default = [pscustomobject]@{ WebHost = "eco.$rootDomain"; ApiHost = "eco-api.$rootDomain" }
    if ($Saved -and $Saved.Domain -eq $rootDomain) { $default = $Saved }
    $web = $(if ($WebHost) { Resolve-PublicHost $WebHost $rootDomain } elseif ($typed) { Read-PublicHost 'Dia chi trang web quan tri' $default.WebHost $rootDomain } else { $default.WebHost })
    $api = $(if ($ApiHost) { Resolve-PublicHost $ApiHost $rootDomain } elseif ($typed) { Read-PublicHost 'Dia chi API cho app dien thoai' $default.ApiHost $rootDomain } else { $default.ApiHost })
    if (-not $web -or -not $api) { throw "Dia chi web va API phai co dang ten.$rootDomain, chi mot cap truoc ten mien goc." }
    if ($web -eq $api) { throw 'Web va API phai dung hai dia chi khac nhau.' }
    $chosen = [pscustomobject]@{ Domain = $rootDomain; WebHost = $web; ApiHost = $api }
    # The saved settings also hold the tunnel that already serves these names.
    if (Test-SameNames $chosen $Saved) { return $Saved }
    return $chosen
}

function Test-SameNames($First, $Second) {
    return $First -and $Second -and $First.Domain -eq $Second.Domain -and $First.WebHost -eq $Second.WebHost -and $First.ApiHost -eq $Second.ApiHost
}

function Invoke-Cloudflared([string[]] $Arguments) {
    $savedHome = $env:HOME
    $ErrorActionPreference = 'Continue'
    $env:HOME = $loginHome
    Push-Location -LiteralPath $projectDir
    try {
        $text = (& $cloudflared @Arguments 2>&1 | ForEach-Object { "$_" }) -join "`n"
        return [pscustomobject]@{ ExitCode = $LASTEXITCODE; Text = $text }
    }
    finally {
        Pop-Location
        $env:HOME = $savedHome
    }
}

# Only this Windows user, SYSTEM and administrators may read the tunnel key.
function Protect-CloudflareFolder {
    New-Item -ItemType Directory -Force -Path $cloudflareDir | Out-Null
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $cloudflareDir /inheritance:r /grant:r "*${me}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warn "Khong gioi han duoc quyen doc thu muc $cloudflareDir. Dung chia se thu muc nay." }
}

# Points one public name at the tunnel and returns the name that was finally used.
function Add-DnsRoute([string] $TunnelId, [string] $Name, [string] $DomainName, [string] $OtherName) {
    $overwrite = @()
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
        $result = Invoke-Cloudflared (@('tunnel', '--origincert', $certificatePath, 'route', 'dns') + $overwrite + @($TunnelId, $Name))
        if ($result.ExitCode -eq 0) {
            # For a name outside the authorised domain Cloudflare registers "name.other-domain".
            if ($result.Text -match "$([regex]::Escape($Name))\.[a-z0-9.-]*[a-z0-9]") {
                throw "Tren trang Cloudflare ban da chon ten mien khac, khong phai $DomainName. Hay chay lai va chon dung $DomainName. Ban ghi DNS thua co the xoa: $($Matches[0])"
            }
            Write-Ok "Da tro $Name ve may nay."
            return $Name
        }
        if ($result.Text -notmatch '1003|already exists') { throw "Khong tao duoc dia chi $Name tren Cloudflare:`n$($result.Text)" }

        Write-Warn "$Name da co san tren Cloudflare: do lan cai truoc, hoac dang dung cho viec khac."
        Write-Warn 'Neu ghi de, noi dang dung dia chi nay se khong vao duoc nua.'
        $answer = "$(Read-Host 'Go GHI DE de thay the, go ten khac (vi du eco2), hoac bam Enter de dung')".Trim()
        if (-not $answer) { throw "Da dung lai. Dia chi $Name van giu nguyen." }
        if ($answer -eq 'GHI DE') { $overwrite = @('--overwrite-dns'); continue }
        $other = Resolve-PublicHost $answer $DomainName
        if (-not $other -or $other -eq $OtherName) { Write-Warn "Khong dung duoc ten '$answer'."; continue }
        $Name = $other
        $overwrite = @()
    }
    throw "Chua tao duoc dia chi $Name."
}

# First run only: the user approves the domain in the browser, then the tunnel and its
# two addresses are created. Later runs need just the key of this one tunnel.
function Register-Tunnel($Settings) {
    Protect-CloudflareFolder
    $tunnelId = ''
    try {
        Remove-Item -LiteralPath $loginHome -Recurse -Force -ErrorAction SilentlyContinue
        New-Item -ItemType Directory -Force -Path (Split-Path $certificatePath) | Out-Null
        Write-Info "Trinh duyet se mo trang Cloudflare. Dang nhap, bam vao $($Settings.Domain) roi bam Authorize."
        Write-Info 'Neu trinh duyet khong tu mo, hay chep duong link ben duoi.'
        $savedHome = $env:HOME
        $env:HOME = $loginHome
        try { & $cloudflared tunnel login | Out-Host } finally { $env:HOME = $savedHome }
        if (-not (Test-Path -LiteralPath $certificatePath)) { throw 'Chua duoc cap quyen tren Cloudflare. Hay chay lai va bam Authorize.' }

        $name = "eco-loop-campus-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        $credentialsFile = "$name.json"
        $result = Invoke-Cloudflared @('tunnel', '--origincert', $certificatePath, 'create', '--credentials-file', ".runtime\cloudflare\$credentialsFile", $name)
        if ($result.ExitCode -ne 0) { throw "Khong tao duoc tunnel tren Cloudflare:`n$($result.Text)" }
        $tunnelId = (Get-Content -LiteralPath (Join-Path $cloudflareDir $credentialsFile) -Raw | ConvertFrom-Json).TunnelID
        Write-Ok "Da tao tunnel $name."

        $web = Add-DnsRoute $tunnelId $Settings.WebHost $Settings.Domain $Settings.ApiHost
        $api = Add-DnsRoute $tunnelId $Settings.ApiHost $Settings.Domain $web
    }
    catch {
        # Nothing uses the new tunnel yet, so a stopped setup leaves none behind.
        if ($tunnelId) {
            Invoke-Cloudflared @('tunnel', '--origincert', $certificatePath, 'delete', '-f', $tunnelId) | Out-Null
            Remove-Item -LiteralPath (Join-Path $cloudflareDir $credentialsFile) -Force -ErrorAction SilentlyContinue
        }
        throw
    }
    finally {
        Remove-Item -LiteralPath $loginHome -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $certificatePath) { Write-Warn "Hay tu xoa file nay, no quan ly duoc ca tai khoan Cloudflare: $certificatePath" }
    }
    $registered = [pscustomobject]@{ Domain = $Settings.Domain; WebHost = $web; ApiHost = $api; TunnelId = $tunnelId; CredentialsFile = $credentialsFile }
    Set-Content -LiteralPath $settingsPath -Value ($registered | ConvertTo-Json) -Encoding ASCII
    Get-ChildItem -LiteralPath $cloudflareDir -Filter 'eco-loop-campus-*.json' | Where-Object { $_.Name -ne $credentialsFile } | Remove-Item -Force
    return $registered
}

# /docs, /openapi.json, /db/health and /chat have no login and neither client uses them.
function Get-TunnelConfig($Settings, [int] $ApiPort, [int] $PagePort) {
    return @"
# Written by scripts/start_domain_server.ps1 on every start.
tunnel: $($Settings.TunnelId)
credentials-file: .runtime/cloudflare/$($Settings.CredentialsFile)
ingress:
  - hostname: $($Settings.ApiHost)
    path: ^/(docs|redoc|openapi\.json|db/health|chat)(/|$)
    service: http_status:404
  - hostname: $($Settings.ApiHost)
    service: http://127.0.0.1:$ApiPort
  - hostname: $($Settings.WebHost)
    service: http://127.0.0.1:$PagePort
  - service: http_status:404
"@
}

function Get-FreePort {
    $listener = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), 0
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}

# Visitors never see the local port, so another program on it is not a reason to stop.
function Get-UsablePort([int] $Port) {
    if (Clear-ProjectPort $Port) { return $Port }
    $free = Get-FreePort
    Write-Info "Port $Port dang duoc ung dung khac dung. Server nay chuyen sang port $free, dia chi ten mien khong doi."
    return $free
}

# The default password is printed in a public repository, so an administrator must not
# keep it once the login page is on the Internet.
function Confirm-NoDefaultPassword {
    $python = Join-Path $projectDir 'backend\.venv\Scripts\python.exe'
    $checker = Join-Path $projectDir 'backend\local_db\check_default_passwords.py'
    $json = & $python $checker
    if ($LASTEXITCODE -ne 0) { throw 'Khong kiem tra duoc mat khau mac dinh, nen server chua duoc mo ra Internet.' }
    $found = "$json" | ConvertFrom-Json
    foreach ($admin in @($found.admins)) {
        Write-Warn "Quan tri vien $($admin.email) con dung mat khau mac dinh, ai doc README cung biet. Hay dat mat khau moi."
        $env:ECOLOOP_NEW_PASSWORD = Read-NewPassword
        try { & $python $checker '--set' $admin.id }
        finally { Remove-Item Env:ECOLOOP_NEW_PASSWORD -ErrorAction SilentlyContinue }
        if ($LASTEXITCODE -ne 0) { throw "Khong doi duoc mat khau cua $($admin.email)." }
        Write-Ok "Da doi mat khau cua $($admin.email)."
    }
    $others = @($found.others.PSObject.Properties | ForEach-Object { "$($_.Value) $($_.Name)" })
    if ($others.Count -gt 0) {
        Write-Warn "Con tai khoan dung mat khau mac dinh: $($others -join ', '). Nguoi la co the dang nhap bang cac tai khoan nay."
        Write-Warn 'Hay bao ho doi mat khau, hoac khoa tai khoan khong dung trong trang quan tri.'
    }
    else { Write-Ok 'Khong con tai khoan nao dung mat khau mac dinh.' }
}

function Start-Tunnel($Settings, [int] $ApiPort, [int] $PagePort) {
    Set-Content -LiteralPath (Join-Path $projectDir $tunnelConfigFile) -Value (Get-TunnelConfig $Settings $ApiPort $PagePort) -Encoding ASCII
    $check = Invoke-Cloudflared @('tunnel', '--config', $tunnelConfigFile, 'ingress', 'validate')
    if ($check.ExitCode -ne 0) { throw "Cau hinh tunnel khong hop le:`n$($check.Text)" }

    $title = 'Eco-loop Campus Tunnel'
    $metricsPort = Get-FreePort
    $window = Start-Process -FilePath 'cmd.exe' -WorkingDirectory $projectDir -PassThru `
        -ArgumentList "/c title $title & scripts\tools\cloudflared.exe tunnel --no-autoupdate --metrics 127.0.0.1:$metricsPort --config $tunnelConfigFile run & pause"
    try { Wait-ForUrl "http://127.0.0.1:$metricsPort/ready" '"readyConnections"\s*:\s*[1-9]' 90 $window $title }
    catch {
        throw ("Tunnel chua noi duoc voi Cloudflare. Xem cua so '$title':`n" +
            "  - 'Unauthorized' hoac 'Tunnel not found': tunnel da bi xoa. Xoa thu muc .runtime\cloudflare roi chay lai file nay.`n" +
            "  - 'failed to dial' hoac 'timeout': mang nay chan cong 7844. Doi mang (vi du 4G) hoac nho nguoi quan tri mang mo cong 7844.")
    }
}

# '' when the public address answers correctly, otherwise a short name for the problem.
function Get-PublicProblem([string] $Url, [string] $ExpectedText) {
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 15
        if ($response.BaseResponse.ResponseUri.Host -like '*.cloudflareaccess.com') { return 'access' }
        if ("$($response.Content)" -match $ExpectedText) { return '' }
        return 'content'
    }
    catch {
        $failure = $_.Exception
        if ($failure -isnot [Net.WebException]) { return $failure.Message }
        if ("$($failure.Status)" -eq 'NameResolutionFailure') { return 'dns' }
        if ("$($failure.Status)" -in 'TrustFailure', 'SecureChannelFailure') { return 'ssl' }
        if (-not $failure.Response) { return $failure.Message }
        $status = [int] $failure.Response.StatusCode
        if ($failure.Response.Headers['cf-mitigated']) { return 'challenge' }
        if ($status -eq 530) { return 'tunnel' }
        if ($status -eq 502) { return 'origin' }
        return "HTTP $status"
    }
}

function Get-ProblemHelp([string] $Problem, [string] $Name) {
    switch ($Problem) {
        'dns' { return "Dia chi $Name chua co hieu luc. Cho 5-30 phut roi chay lai." }
        'ssl' { return "Cloudflare chua cap xong chung chi HTTPS cho $Name. Ten mien moi them thuong can 15 phut, co khi 24 gio. Chay lai sau." }
        'tunnel' { return "$Name dang tro toi tunnel khac. Xoa thu muc .runtime\cloudflare, chay lai file nay va go GHI DE khi duoc hoi." }
        'origin' { return 'Cloudflare da vao toi may nay nhung API hoac web khong tra loi. Xem loi trong hai cua so server.' }
        'challenge' { return "Cloudflare dang bat trang kiem tra trinh duyet cho $Name nen app dien thoai khong vao duoc. Tat 'Under Attack Mode' va 'Bot Fight Mode' cho ten mien nay." }
        'access' { return "$Name dang bi Cloudflare Access bat dang nhap nen app dien thoai khong vao duoc. Bo dia chi nay khoi Zero Trust > Access." }
        'content' { return "$Name tra ve noi dung khac voi Eco-loop Campus. Kiem tra Rules/Workers cua ten mien nay tren Cloudflare." }
        default { return "$Name tra loi: $Problem" }
    }
}

function Test-PublicDns([string] $Name) {
    return [bool] @(Resolve-DnsName -Name $Name -Type A -Server '1.1.1.1' -DnsOnly -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress }).Count
}

function Confirm-PublicAddress([string] $Url, [string] $ExpectedText, [int] $TimeoutSeconds = 180) {
    $name = ([Uri] $Url).Host
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        $problem = Get-PublicProblem $Url $ExpectedText
        if (-not $problem) { Write-Ok "$name vao duoc tu Internet."; return }
        if ($clock.Elapsed.TotalSeconds -ge $TimeoutSeconds) { break }
        Start-Sleep -Seconds 5
        Clear-DnsClientCache -ErrorAction SilentlyContinue
    }
    if ($problem -eq 'dns' -and (Test-PublicDns $name)) {
        Write-Warn "$name da co tren Internet nhung mang o day chua cap nhat. Thu bang 4G, hoac cho 5-30 phut."
        return
    }
    throw (Get-ProblemHelp $problem $name)
}

function Start-DomainServer {
    New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
    # Set for another tunnel on this computer, these would make cloudflared run that one.
    foreach ($name in 'TUNNEL_TOKEN', 'TUNNEL_TOKEN_FILE', 'TUNNEL_CRED_FILE', 'TUNNEL_CRED_CONTENTS', 'TUNNEL_ORIGIN_CERT', 'TUNNEL_NAME', 'TUNNEL_HOSTNAME', 'TUNNEL_URL') {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    Write-Title '[1/7] Chon ten mien'
    $saved = Read-SavedSettings
    $settings = Select-DomainSettings $saved
    Write-Ok "Web: https://$($settings.WebHost)   API: https://$($settings.ApiHost)"

    Write-Title '[2/7] Kiem tra Python, Node.js, PostgreSQL, cloudflared'
    # Without this variable the runtime check also provides cloudflared.
    Remove-Item Env:ECOLOOP_TUNNEL -ErrorAction SilentlyContinue
    & (Join-Path $PSScriptRoot 'ensure_windows_runtime.ps1') -Mode all -WithPostgres

    Write-Title '[3/7] Ket noi ten mien voi may nay'
    if (Test-SameNames $settings $saved) { Write-Ok 'Da lam o lan chay truoc.' }
    else { $settings = Register-Tunnel $settings }
    $apiUrl = "https://$($settings.ApiHost)"
    $webUrl = "https://$($settings.WebHost)"

    Write-Title '[4/7] Chuan bi database'
    # Closed until the passwords are checked again in step 6.
    Stop-OldServer @($BackendPort, $WebPort)
    $apiPort = Get-UsablePort $BackendPort
    $pagePort = Get-UsablePort $WebPort
    # Inherited by the server windows. The servers listen on this computer only; the
    # start files must not open their own temporary tunnels.
    $env:BACKEND_HOST = '127.0.0.1'
    $env:WEB_HOST = '127.0.0.1'
    $env:BACKEND_PORT = "$apiPort"
    $env:WEB_PORT = "$pagePort"
    $env:REACT_APP_API_URL = $apiUrl
    $origins = @($webUrl, "http://127.0.0.1:$pagePort", "http://localhost:$pagePort") + @("$env:CORS_ORIGINS" -split ',')
    $env:CORS_ORIGINS = @($origins | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique) -join ','
    $env:ECOLOOP_TUNNEL = '0'
    Initialize-ServerDatabase @($apiPort, $pagePort) ''

    Write-Title '[5/7] Khoi dong API va web'
    Write-Info 'Lan dau co the mat 10-20 phut de tai thu vien. Dung dong cac cua so moi mo.'
    $backendTitle = 'Eco-loop Campus API'
    $webTitle = 'Eco-loop Campus Web'
    $backendWindow = Start-ServerWindow $backendTitle 'start_backend.bat'
    $webWindow = Start-ServerWindow $webTitle 'start_frontend.bat'
    Wait-ForUrl "http://127.0.0.1:$apiPort/api/health/db" '"status"\s*:\s*"ok"' 2700 $backendWindow $backendTitle
    Write-Ok 'API da san sang.'
    Wait-ForUrl "http://127.0.0.1:$pagePort/" '<div id="root"' 1800 $webWindow $webTitle
    Write-Ok 'Web da san sang.'

    Write-Title '[6/7] Kiem tra mat khau roi mo ra Internet'
    Confirm-NoDefaultPassword
    Start-Tunnel $settings $apiPort $pagePort
    Write-Ok 'Da noi voi Cloudflare.'

    Write-Title '[7/7] Thu vao bang ten mien'
    Confirm-PublicAddress "$apiUrl/api/health/db" '"status"\s*:\s*"ok"'
    Confirm-PublicAddress "$webUrl/" '<div id="root"'

    Write-Host ''
    Write-Host '==================================================='
    Write-Host ' SERVER DANG CHAY TREN TEN MIEN RIENG' -ForegroundColor Green
    Write-Host " Web quan tri : $webUrl"
    Write-Host " API cho app  : $apiUrl"
    Write-Host '==================================================='
    if (-not $saved -or $saved.ApiHost -ne $settings.ApiHost) {
        Write-Host "Build app dien thoai mot lan: build_apk_from_api.bat $apiUrl"
        if ($saved) { Write-Warn "Dia chi API da doi tu $($saved.ApiHost). App build voi dia chi cu se khong ket noi duoc." }
    }
    Write-Host 'Hai dia chi nay khong doi nua. App va web dung duoc o moi mang.'
    Write-Host 'De server tiep tuc chay: giu mo ba cua so "API", "Web", "Tunnel" va khong cho may Sleep.'
    Write-Host 'Sau khi khoi dong lai may hoac lo dong mot cua so, chi can chay lai file nay.'
}

# Lets the tests load the functions without starting anything.
if ($MyInvocation.InvocationName -eq '.') { return }

try {
    Start-DomainServer
    exit 0
}
catch {
    Write-Host ''
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
