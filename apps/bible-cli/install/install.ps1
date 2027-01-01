# Installs Bible CLI's `bible` command on Windows 10 or 11:
#
#   powershell -c "irm https://biblecli.org/install.ps1 | iex"
#
# Nothing has to be there first, and it never asks for an administrator. Everything it makes is in
# %LOCALAPPDATA%\BibleCLI: the command, and a copy of Node that only it uses. It adds the command's folder to your
# own PATH, and says so. Run it again any time to get the newest version. To take it away, and keep your study:
#
#   powershell -c "& ([scriptblock]::Create((irm https://biblecli.org/install.ps1))) -Uninstall"
#
# The source is at https://github.com/Divine-Creative-Ministries/bible-cli, in apps/bible-cli/install.

param([switch]$Uninstall, [string]$Version = 'latest')

# all of it in one block, so a download that stops halfway does nothing, and none of its names stay in your window
& {
  Set-StrictMode -Version 2
  $ErrorActionPreference = 'Stop'
  # drawing the progress bar makes Windows PowerShell's own download many times slower
  $ProgressPreference = 'SilentlyContinue'

  $package = '@divine-creative-ministries/bible-cli'
  # Node, and what its files have to be. pin.mjs writes these.
  $nodeVersion = '24.24.0'
  $sums = @{
    'win-arm64' = 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f'
    'win-x64' = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
  }

  $root = Join-Path $env:LOCALAPPDATA 'BibleCLI'
  # the command sits beside node_modules, which is how the desktop app finds the study tools
  $app = Join-Path $root 'app'

  # Your PATH as it's written down, with things like %USERPROFILE% still in it
  function Get-OwnPath {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
    if (-not $key) { return '' }
    try { return [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames') } finally { $key.Close() }
  }
  function Set-OwnPath([string]$path) {
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    try { $key.SetValue('Path', $path, 'ExpandString') } finally { $key.Close() }
    # this is what tells Windows to read it again, so new windows have it
    [Environment]::SetEnvironmentVariable('BIBLE_CLI_TOLD', '1', 'User')
    [Environment]::SetEnvironmentVariable('BIBLE_CLI_TOLD', $null, 'User')
  }
  # A virus scanner can hold on to new files for a moment
  function Move-Patiently([string]$from, [string]$to) {
    for ($try = 1; ; $try++) {
      try { [IO.Directory]::Move($from, $to); return } catch { if ($try -ge 20) { throw }; Start-Sleep -Milliseconds 500 }
    }
  }
  function Remove-Quietly([string]$path) {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue }
  }

  $work = $null
  try {
    $own = @((Get-OwnPath) -split ';' | Where-Object { $_ })

    if ($Uninstall) {
      if (-not (Test-Path -LiteralPath $root)) { throw "Bible CLI wasn't installed this way. If npm installed it: npm uninstall -g $package" }
      Remove-Quietly $root
      if (Test-Path -LiteralPath $root) { throw "Bible CLI is still open somewhere. Close it, and any AI app that uses it, and run this again." }
      if ($own -contains $app) { Set-OwnPath (($own | Where-Object { $_ -ne $app }) -join ';') }
      Write-Host 'Bible CLI is gone from this computer.'
      if (Test-Path -LiteralPath (Join-Path $HOME '.bible-cli')) { Write-Host 'Your study is still in .bible-cli in your own folder, and so are the Bibles you downloaded.' }
      return
    }

    if ($Version -notmatch '^[0-9A-Za-z.-]+$') { throw "That isn't a version." }
    if ([Environment]::OSVersion.Version.Major -lt 10) { throw 'This needs Windows 10 or 11. Bible CLI also runs in your browser: https://app.biblecli.org' }
    # an emulated PowerShell says what it pretends to be, so Windows itself is asked
    $chip = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE
    $kind = switch ($chip) { 'ARM64' { 'win-arm64' } 'AMD64' { 'win-x64' } default { throw "This needs a 64-bit Windows. Bible CLI also runs in your browser: https://app.biblecli.org" } }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    # everything is made in a folder of its own and only moved over when it works, so what you have stays until then
    $work = Join-Path $root ('new-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
    New-Item -ItemType Directory -Force -Path $work | Out-Null

    $nodeHome = Join-Path $root "node-v$nodeVersion"
    $node = Join-Path $nodeHome 'node.exe'
    if (-not (Test-Path -LiteralPath $node) -or (& $node --version) -ne "v$nodeVersion") {
      Write-Host "Getting Node $nodeVersion, which only Bible CLI will use"
      $zip = Join-Path $work 'node.zip'
      try { Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-$kind.zip" -OutFile $zip }
      catch { throw "Node didn't come down. Check your connection, and run this again. ($($_.Exception.Message))" }
      $sha = [Security.Cryptography.SHA256]::Create()
      $file = [IO.File]::OpenRead($zip)
      try { $sum = [BitConverter]::ToString($sha.ComputeHash($file)).Replace('-', '').ToLowerInvariant() } finally { $file.Close(); $sha.Dispose() }
      if ($sum -ne $sums[$kind]) { throw "What came down isn't the Node it should be, so it wasn't used. Nothing was changed. Run this again in a while." }
      # Windows has had its own tar since 2018, and it's much faster at this
      $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
      if (Test-Path -LiteralPath $tar) { & $tar -xf $zip -C $work } else { Expand-Archive -LiteralPath $zip -DestinationPath $work }
      $came = Join-Path $work "node-v$nodeVersion-$kind"
      if ((& (Join-Path $came 'node.exe') --version) -ne "v$nodeVersion") { throw "Node doesn't run on this computer." }
      Remove-Quietly $nodeHome
      Move-Patiently $came $nodeHome
      Remove-Quietly $zip
    }

    Write-Host 'Getting Bible CLI'
    $new = Join-Path $work 'app'
    $said = Join-Path $work 'said'
    $before = $env:Path
    $env:Path = "$nodeHome;$before"
    New-Item -ItemType Directory -Path $new | Out-Null
    [IO.File]::WriteAllText((Join-Path $new 'package.json'), '{ "private": true }')
    # no add-ons to compile, and nothing that runs by itself: this Node has all it needs. (npm would bring the add-ons
    # anyway if this were --global.)
    # PowerShell takes anything a program says on its second channel for a mistake, so npm's goes to a file
    $ErrorActionPreference = 'Continue'
    & $node (Join-Path $nodeHome 'node_modules\npm\bin\npm-cli.js') install --prefix $new --cache (Join-Path $work 'cache') `
      --omit=optional --ignore-scripts --no-audit --no-fund --no-update-notifier --loglevel=error "$package@$Version" > $said 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $env:Path = $before
    if ($code -ne 0) { Get-Content -LiteralPath $said | Write-Host; throw "Bible CLI didn't come down, and nothing was changed. The lines above say why." }

    $bible = 'node_modules\@divine-creative-ministries\bible-cli\bin\bible.js'
    $now = & $node (Join-Path $new $bible) --version
    if ($LASTEXITCODE -ne 0 -or -not $now) { throw "It came down but doesn't start, so nothing was changed." }
    # One of these is for Windows' two terminals, and the other for Git Bash. They go by where they are themselves, so any
    # letter can be in your name
    [IO.File]::WriteAllText((Join-Path $new 'bible.cmd'), "@`"%~dp0..\node-v$nodeVersion\node.exe`" `"%~dp0$bible`" %*`r`n")
    $slashes = $bible.Replace('\', '/')
    [IO.File]::WriteAllText((Join-Path $new 'bible'), "#!/bin/sh`nhere=`$(cd `"`$(dirname `"`$0`")`" && pwd)`nexec `"`$here/../node-v$nodeVersion/node.exe`" `"`$here/$slashes`" `"`$@`"`n")

    if (Test-Path -LiteralPath $app) { Move-Patiently $app (Join-Path $work 'before') }
    Move-Patiently $new $app
    Get-ChildItem -LiteralPath $root -Directory -Filter 'node-v*' | Where-Object { $_.FullName -ne $nodeHome } | ForEach-Object { Remove-Quietly $_.FullName }

    Write-Host ''
    Write-Host "Bible CLI $now is ready."
    if ($own -notcontains $app) {
      Set-OwnPath ((@($app) + $own) -join ';')
      Write-Host 'Added it to your PATH.'
    }
    if (($env:Path -split ';') -contains $app) { Write-Host 'Type: bible' } else { Write-Host 'Open a new terminal window, and type: bible' }
  }
  finally {
    if ($work) { Remove-Quietly $work }
  }
}
