param([string]$ReleaseDir = "$PSScriptRoot/../dist/releases/windows")
$ErrorActionPreference = 'Stop'
$version = (Get-Content "$PSScriptRoot/../package.json" -Raw | ConvertFrom-Json).version
$root = Join-Path $env:RUNNER_TEMP '闲宝 Windows 安装测试'
$install = Join-Path $root '安装目录 with spaces'
$portable = Join-Path $root '免安装'
New-Item -ItemType Directory -Force $root | Out-Null
$env:DOTNET_ROOT = Join-Path $root 'no-global-dotnet'
$env:DOTNET_ROOT_X64 = $env:DOTNET_ROOT
$env:DOTNET_MULTILEVEL_LOOKUP = '0'
$env:DOTNET_ROLL_FORWARD = 'Disable'
$env:DOTNET_BUNDLE_EXTRACT_BASE_DIR = Join-Path $root 'runtime-extract'
$setup = (Resolve-Path "$ReleaseDir/XianBao-Auto-Butler-$version-Windows-x64-Setup.exe").Path
$report = [ordered]@{ version = $version; checks = @() }
function Check($condition, $name) {
    if (-not $condition) { throw "FAIL: $name" }
    Write-Host "PASS: $name"
    $report.checks += $name
}
function Verify-App($exe, $port, $name) {
    $diagnostics = Join-Path $root "$name-runtime.json"
    $p = Start-Process $exe -ArgumentList "--diagnostics `"$diagnostics`"" -PassThru -Wait
    Check ($p.ExitCode -eq 0 -and (Test-Path $diagnostics)) "$name runs without a global runtime"
    $info = Get-Content $diagnostics -Raw | ConvertFrom-Json
    Check ($info.version -eq $version -and $info.architecture -eq 'X64') "$name has the correct version and architecture"
    Check ($info.integratedRuntime -eq $true -and $info.runtimeModule -eq $exe) "$name runs with CoreCLR integrated into its own EXE"
    $p = Start-Process $exe -ArgumentList "--headless --port $port" -PassThru
    try {
        $ready = $false
        for ($i = 0; $i -lt 25; $i++) {
            if ($p.HasExited) { throw "$name exited unexpectedly: $($p.ExitCode)" }
            try {
                $health = Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 2
                if ($health.product -eq 'XianBaoAutoButler' -and $health.version -eq $version) { $ready = $true; break }
            } catch { Start-Sleep -Milliseconds 400 }
        }
        Check $ready "$name starts the loopback workbench"
        $page = Invoke-WebRequest "http://127.0.0.1:$port/" -TimeoutSec 5
        Check ($page.StatusCode -eq 200 -and $page.Content.Contains('XianBaoIm') -and $page.Content.Contains('app-shell')) "$name serves the complete application"
        try { Invoke-WebRequest "http://127.0.0.1:$port/api/platform/proxy" -Method Post -Headers @{ Origin = 'https://unrelated.example' } -Body '{}' -TimeoutSec 5; throw 'Cross-origin proxy was accepted' }
        catch { Check ([int]$_.Exception.Response.StatusCode -eq 403) "$name rejects cross-origin proxy requests" }
    } finally { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } }
}
try {
    $p = Start-Process $setup -ArgumentList "/S /D=$install" -PassThru -Wait
    Check ($p.ExitCode -eq 0) 'installer succeeds'
    $exe = Join-Path $install 'XianBaoAutoButler.exe'
    Check (Test-Path $exe) 'installer writes the real executable'
    Check (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) '闲宝自动管家.lnk')) 'desktop shortcut exists'
    Check (Test-Path (Join-Path ([Environment]::GetFolderPath('Programs')) '闲宝自动管家/闲宝自动管家.lnk')) 'start menu shortcut exists'
    $uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler'
    Check ((Get-ItemProperty $uninstallKey).DisplayVersion -eq $version) 'Windows installed-app entry exists'
    Verify-App $exe 18992 'installed'
    $sentinel = Join-Path $install 'keep-existing-file.txt'
    Set-Content $sentinel 'preserve existing data'
    $p = Start-Process $setup -ArgumentList "/S /D=$install" -PassThru -Wait
    Check ($p.ExitCode -eq 0 -and (Test-Path $sentinel)) 'upgrade preserves existing files'
    Expand-Archive "$ReleaseDir/XianBao-Auto-Butler-$version-Windows-x64-Portable.zip" -DestinationPath $portable -Force
    node "$PSScriptRoot/verify-windows-bundle.js" (Join-Path $portable 'XianBaoAutoButler.exe') $setup
    if ($LASTEXITCODE -ne 0) { throw 'Portable bundle inspection failed' }
    Verify-App (Join-Path $portable 'XianBaoAutoButler.exe') 18993 'portable'
    $p = Start-Process (Join-Path $install 'Uninstall.exe') -ArgumentList '/S' -PassThru -Wait
    for ($i = 0; $i -lt 25 -and ((Test-Path $exe) -or (Test-Path $uninstallKey)); $i++) { Start-Sleep -Milliseconds 400 }
    Check (-not (Test-Path $exe) -and -not (Test-Path $uninstallKey)) 'uninstall removes application and installed-app entry'
    Check (Test-Path $sentinel) 'uninstall preserves files it does not own'
    Check (-not (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) '闲宝自动管家.lnk'))) 'uninstall removes desktop shortcut'
    $report.result = 'passed'
} finally {
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $root 'windows-install-report.json') -Encoding utf8
}
