[CmdletBinding()]
param(
    [scriptblock]$Build
)

$lowSpaceThreshold = 30GB
$projectPath = Split-Path -Parent $PSScriptRoot
$tempPath = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$volumes = @($projectPath, $tempPath) |
    ForEach-Object { [IO.Path]::GetPathRoot($_) } |
    Sort-Object -Unique

$npmCachePaths = @(
    if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'npm-cache' }
    if ($env:APPDATA) { Join-Path $env:APPDATA 'npm-cache' }
    if ($env:npm_config_cache) { [IO.Path]::GetFullPath($env:npm_config_cache) }
)

function Test-SkippedDirectory([IO.DirectoryInfo]$Directory) {
    return (($Directory.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) -or
        ($Directory.Name -in @('npm-cache', '.npm')) -or
        ($Directory.FullName -in $npmCachePaths)
}

function Write-TemporaryDirectorySizes {
    $root = [IO.DirectoryInfo]::new($tempPath)
    if (!$root.Exists -or !$root.Parent -or (Test-SkippedDirectory $root)) {
        Write-Warning "Temp-Ordner kann nicht direkt geprüft werden: $tempPath"
        return
    }

    $unreadable = 0
    try {
        $children = $root.GetDirectories()
    } catch {
        Write-Warning "Temp-Ordner kann nicht gelesen werden: $tempPath"
        return
    }

    $sizes = foreach ($child in $children) {
        if (Test-SkippedDirectory $child) { continue }

        $pending = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
        $pending.Push($child)
        $bytes = 0L
        while ($pending.Count -gt 0) {
            $directory = $pending.Pop()
            try {
                foreach ($entry in $directory.EnumerateFileSystemInfos()) {
                    if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                    if ($entry -is [IO.DirectoryInfo]) {
                        if (!(Test-SkippedDirectory $entry)) { $pending.Push($entry) }
                    } else {
                        $bytes += $entry.Length
                    }
                }
            } catch {
                $unreadable++
            }
        }

        [pscustomobject]@{ Path = $child.FullName; Bytes = $bytes }
    }

    Write-Host "Groesste lesbare Temp-Ordner unter $tempPath (logische Dateigroesse):"
    $sizes | Sort-Object Bytes -Descending | Select-Object -First 10 | ForEach-Object {
        Write-Host ('  {0:N2} GiB  {1}' -f ($_.Bytes / 1GB), $_.Path)
    }
    if ($unreadable -gt 0) {
        Write-Warning "$unreadable Unterordner konnten nicht vollstaendig gelesen werden."
    }
}

function Write-StorageSnapshot([string]$Phase, [hashtable]$Previous = @{}) {
    $snapshot = @{}
    foreach ($volume in $volumes) {
        try {
            $free = [IO.DriveInfo]::new($volume).AvailableFreeSpace
        } catch {
            Write-Warning "Freier Speicher konnte nicht gemessen werden: $volume"
            continue
        }

        $snapshot[$volume] = $free
        $line = '{0} | {1} {2:N2} GiB frei' -f $Phase, $volume, ($free / 1GB)
        if ($Previous.ContainsKey($volume)) {
            $delta = ($free - $Previous[$volume]) / 1GB
            $line += ' ({0:+0.00;-0.00;0.00} GiB zum Start)' -f $delta
        }
        Write-Host $line
    }

    if (@($snapshot.Values | Where-Object { $_ -lt $lowSpaceThreshold }).Count -gt 0) {
        Write-Warning 'Weniger als 30 GiB freier Speicher auf einem Build-Laufwerk.'
        Write-TemporaryDirectorySizes
    }
    return $snapshot
}

if (!$Build) {
    $null = Write-StorageSnapshot 'Speichercheck'
    return
}

$before = Write-StorageSnapshot 'Vor dem Build'
try {
    $global:LASTEXITCODE = 0
    & $Build
    $succeeded = $?
    $buildExitCode = $global:LASTEXITCODE
    if (!$succeeded -and $buildExitCode -eq 0) { $buildExitCode = 1 }
} finally {
    $null = Write-StorageSnapshot 'Nach dem Build' $before
}

exit $buildExitCode
