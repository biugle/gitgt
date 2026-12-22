param([Parameter(Mandatory=$true)][string]$DevName, [Parameter(Mandatory=$true)][string]$DevIdentifier, [Parameter(Mandatory=$true)][string]$DevExecutable)
$ErrorActionPreference = 'Stop'
$roots = @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKCU:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')
foreach ($root in $roots) {
    if (-not (Test-Path -LiteralPath $root)) { continue }
    $entries = Get-ChildItem -LiteralPath $root | ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath } | Where-Object { $_.DisplayName -ceq $DevName }
    foreach ($entry in $entries) {
        # Tauri NSIS registers the exact product name/identifier and its own uninstaller.
        if ($entry.PSChildName -cne $DevName -and $entry.PSChildName -cne $DevIdentifier) {
            throw "Unexpected registration for $DevName. Check the installed application before cleaning."
        }
        $command = $entry.UninstallString
        if ($command -match '^"([^"]+\.exe)"$') { $uninstaller = $Matches[1] }
        elseif ($command -match '^([A-Za-z]:\\.*\.exe)$') { $uninstaller = $Matches[1] }
        else { throw "Unexpected uninstall command for $DevName" }
        if ((Split-Path -Leaf $uninstaller) -ine 'uninstall.exe' -or -not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) {
            throw "Missing or unexpected uninstaller for $DevName"
        }
        $directory = Split-Path -Parent $uninstaller
        if ($entry.InstallLocation -and [IO.Path]::GetFullPath($entry.InstallLocation).TrimEnd('\') -ine [IO.Path]::GetFullPath($directory).TrimEnd('\')) {
            throw "Unexpected install directory for $DevName"
        }
        $executable = Join-Path $directory $DevExecutable
        $running = @(Get-Process | Where-Object { $_.Path -and $_.Path -ieq $executable })
        foreach ($app in $running) {
            if (-not $app.CloseMainWindow() -or -not $app.WaitForExit(30000)) { throw "Quit $DevName normally before cleaning local packages" }
        }
        $result = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
        if ($result.ExitCode -ne 0 -or (Test-Path -LiteralPath $entry.PSPath)) { throw "Uninstall failed for $DevName" }
        Write-Output "Uninstalled $DevName"
    }
}
