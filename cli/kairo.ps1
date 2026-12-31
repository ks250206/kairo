# Use an explicit file policy rooted at the deck, like the POSIX launcher.
$ErrorActionPreference = "Stop"
$opts = @()
$title = "no"
$file = $null
for ($i = 0; $i -lt $args.Count; $i++) {
    $a = $args[$i]
    if ($a -in @("--help", "-h")) {
        Write-Output "kairo [--title] [--wave] [--rtol N] [--format csv|json|raw|svg] [--trace NAME] FILE.cir|-"
        exit 0
    }
    if ($a -eq "--title") { $title = "yes"; continue }
    if ($a -eq "--wave") { $opts += $a; continue }
    if ($a -in @("--rtol", "--format", "--trace", "--engine")) {
        $i++
        if ($i -ge $args.Count) { throw "Missing argument for $a" }
        if ($a -eq "--engine") {
            if ($args[$i] -ne "shiki") { throw "Only the Shiki engine is bundled on Windows" }
        } else { $opts += @($a, $args[$i]) }
        continue
    }
    if ($null -ne $file) { throw "Expected one input file" }
    $file = $a
}
if (!$file) { throw "Expected FILE.cir or -" }
$policy = [IO.Path]::GetTempFileName()
$spool = $null
$utf8 = New-Object System.Text.UTF8Encoding($false)
try {
    if ($file -eq "-") {
        $candidate = Join-Path $PWD ([IO.Path]::GetRandomFileName())
        $stream = [IO.File]::Open($candidate, 'CreateNew', 'Write')
        $spool = $candidate
        try { [Console]::OpenStandardInput().CopyTo($stream) } finally { $stream.Dispose() }
        $file = $spool
    }
    $path = (Resolve-Path -LiteralPath $file).ProviderPath
    $spec = @{files=@{root=[IO.Path]::GetDirectoryName($path);allow=@("read")}}
    [IO.File]::WriteAllText($policy, ($spec | ConvertTo-Json -Depth 4 -Compress), $utf8)
    & "$PSScriptRoot\bin\kairo-core.exe" --policy $policy -- ([IO.Path]::GetFileName($path)) $title @opts
    exit $LASTEXITCODE
} finally {
    Remove-Item -LiteralPath $policy -Force
    if ($spool) { Remove-Item -LiteralPath $spool -Force }
}
