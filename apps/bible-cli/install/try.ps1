# Tries install.ps1 the way people run it. It installs for whoever runs it and takes it away again, so it's for a
# computer made for trying things, as GitHub's are:  powershell -File apps\bible-cli\install\try.ps1
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'This is for a computer made for trying things. Set CI to 1 if this is one.' }
$script = Join-Path $PSScriptRoot 'install.ps1'
$root = Join-Path $env:LOCALAPPDATA 'BibleCLI'
$bad = 0
function Ok([string]$what, [scriptblock]$is) {
  $yes = $false
  try { $yes = [bool](& $is) } catch { Write-Host $_ }
  if ($yes) { Write-Host "ok    $what" } else { Write-Host "FAIL  $what"; $script:bad++ }
}
# in a window of its own, with Windows PowerShell, read and run as irm | iex does, and with no Node to be found
function Install([string]$options = '', [string]$file = $script) {
  $path = $env:Path
  $env:Path = "$env:SystemRoot\System32;$env:SystemRoot;$env:SystemRoot\System32\WindowsPowerShell\v1.0"
  $read = "Get-Content -Raw -LiteralPath '$file'"
  $run = if ($options) { "& ([scriptblock]::Create(($read))) $options" } else { "$read | iex" }
  $ErrorActionPreference = 'Continue'
  try { $said = & powershell.exe -NoProfile -Command $run 2>&1 | Out-String; $script:code = $LASTEXITCODE } finally { $env:Path = $path }
  Write-Host $said
  return $said
}
# what a window opened now would have
function Window { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ";$env:SystemRoot\System32;$env:SystemRoot" }
$old = $env:Path

# somebody's PATH with a name in it that Windows fills in
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
$key.SetValue('Path', "%USERPROFILE%\mine;$($key.GetValue('Path', '', 'DoNotExpandEnvironmentNames'))", 'ExpandString')

$said = Install
Ok 'it installs' { $code -eq 0 -and $said -match 'is ready' -and $said -match 'new terminal window' }
Window
Ok 'a new window finds it' { (Get-Command bible).Source -eq "$root\app\bible.cmd" }
Ok 'there is no other Node in this window' { -not (Get-Command node -ErrorAction SilentlyContinue) }
Ok 'it says which version' { (bible --version) -match '^\d+\.\d+\.\d+' }
Ok 'it reads a verse' { ((bible 'John 3:16') -join ' ') -match 'loved the world' }
Ok 'the command prompt has it too' { ((cmd /c 'bible "John 3:16"') -join ' ') -match 'loved the world' }
Ok 'the study tools answer' { ((bible ref 'jn 3 16' --json) -join ' ') -match '43003016' }
Ok 'it keeps a note' { bible notes add 'so loved' --on 'John 3:16' | Out-Null; ((bible notes) -join ' ') -match 'so loved' }
$bash = 'C:\Program Files\Git\bin\bash.exe'
if (Test-Path $bash) { Ok 'Git Bash has it too' { ((& $bash -c 'bible "John 3:16"') -join ' ') -match 'loved the world' } }
Ok 'the PATH kept its own names' { $key.GetValue('Path', '', 'DoNotExpandEnvironmentNames') -like "$root\app;%USERPROFILE%\mine*" }
Ok 'nothing is left lying around' { -not (Get-ChildItem $root | Where-Object { $_.Name -notmatch '^(app|node-v[\d.]+)$' }) }

# again, while it's open somewhere, as it is when an AI app uses it
$open = Start-Process -PassThru -WindowStyle Hidden "$root\app\bible.cmd" -ArgumentList 'mcp', '--http'
Start-Sleep 3
$said = Install
Ok 'the second time, Node does not come down again' { $code -eq 0 -and $said -notmatch 'Getting Node' -and $said -match 'is ready' }
Ok 'the second time, the PATH stays as it is' { @($key.GetValue('Path') -split ';' | Where-Object { $_ -eq "$root\app" }).Count -eq 1 }
Ok 'it still works' { ((bible 'John 3:16') -join ' ') -match 'loved the world' }
taskkill /T /F /PID $open.Id | Out-Null
Start-Sleep 1

# when it can't, nothing changes
$wrong = Join-Path $env:TEMP 'wrong.ps1'
(Get-Content -Raw $script) -replace "(?m)^(    'win-\w+' = ')[0-9a-f]{4}", '${1}0000' -replace "'24\.24\.0'", "'24.23.0'" | Set-Content $wrong
$said = Install '' $wrong
Ok 'a Node that is not the right one is not used' { $code -ne 0 -and $said -match 'Node it should be' -and ((bible 'John 3:16') -join ' ') -match 'loved the world' }
$said = Install '-Version 99.0.0'
Ok 'a version that is not there changes nothing' { $code -ne 0 -and $said -match 'nothing was changed' -and ((bible 'John 3:16') -join ' ') -match 'loved the world' }

$said = Install '-Uninstall'
Ok 'uninstalling takes the command away' { $code -eq 0 -and -not (Test-Path $root) -and $key.GetValue('Path', '', 'DoNotExpandEnvironmentNames') -notlike '*BibleCLI*' }
Ok 'uninstalling keeps your study' { (Test-Path "$HOME\.bible-cli") -and $said -match 'study is still' }
$key.Close(); $env:Path = $old
if ($bad) { exit 1 }
Write-Host 'All good.'
