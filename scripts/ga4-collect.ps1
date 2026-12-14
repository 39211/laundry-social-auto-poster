# Daily GA4 collection: writes today's LINE-click numbers into the leads
# ledger so the daily report always has a same-day-to-yesterday comparison.
# Runs late (23:10, after Day-Audit) so the day's traffic is as complete as
# GA4's near-real-time processing allows.
#
# ga4Report.ts defaults --date to `new Date().toISOString()`, which is UTC,
# not Taipei -- between Taipei 00:00 and 08:00 that silently resolves to the
# wrong calendar day (the F16 clock-drift trap in a new shape). This wrapper
# always computes and passes the Taipei date explicitly so the ledger entry
# never depends on what time the scheduler happens to fire.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = Split-Path -Parent $PSScriptRoot
$tz = [TimeZoneInfo]::FindSystemTimeZoneById("Taipei Standard Time")
$now = [TimeZoneInfo]::ConvertTime([DateTime]::UtcNow, $tz)
$date = $now.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)

$outDir = Join-Path $root "output\ga4-collect-logs"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$logFile = Join-Path $outDir "$date.log"

function Write-Log([string]$m) {
    $stamp = [TimeZoneInfo]::ConvertTime([DateTime]::UtcNow, $tz)
    $line = "[{0:yyyy-MM-dd HH:mm:ss}] {1}" -f $stamp, $m
    Write-Host $line
    Add-Content -Path $logFile -Value $line -Encoding utf8
}

Write-Log "Collecting GA4 for $date."
Push-Location $root
$out = cmd /c "npm.cmd run ga4-report -- --date $date 2>&1"
$exit = $LASTEXITCODE
Pop-Location
$out | ForEach-Object { Write-Log $_ }

if ($exit -ne 0) {
    Write-Log "ga4-report exited $exit."
} else {
    Write-Log "Done."
}

# LINE-click collection alone cannot verify whether Google organic or an AI
# referral produced a session. Record that separate read-only GA4 view in the
# same scheduled window; a missing OAuth scope is written as unmeasured, never
# as a false zero, and does not alter the LINE ledger.
Write-Log "Collecting GA4 organic and AI referral traffic for $date."
Push-Location $root
$outAi = cmd /c "npm.cmd run ga4-ai-traffic -- --date $date --no-fail 2>&1"
$exitAi = $LASTEXITCODE
Pop-Location
$outAi | ForEach-Object { Write-Log $_ }
$aiText = $outAi -join [Environment]::NewLine

if ($exitAi -ne 0) {
    Write-Log "ga4-ai-traffic exited $exitAi; organic and AI traffic remain unmeasured."
} elseif ($aiText -match '"skipped"\s*:\s*true') {
    Write-Log "ga4-ai-traffic reported unmeasured; no zero was recorded."
} else {
    Write-Log "Done."
}

# LINE clicks per minute for the invisible time-match (B2-8b). Yesterday and
# the two days before it are re-fetched because GA4 fills in late events.
# Informational only: the exit code left by the steps above is restored after
# this step, so its failure never changes the scheduled task's outcome.
$exitBeforeMinutes = if ($exit -ne 0) { $exit } else { $exitAi }
$yesterday = $now.AddDays(-1).ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
Write-Log "Collecting GA4 LINE clicks per minute for $yesterday (3 days)."
try {
    Push-Location $root
    try {
        $outMin = cmd /c "npm.cmd run ga4-line-minutes -- --date $yesterday --days 3 2>&1"
        $exitMin = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    $outMin | ForEach-Object { Write-Log $_ }
    if ($exitMin -eq 3) {
        Write-Log "ga4-line-minutes exited 3: GA4 property time zone is not Asia/Taipei; minute clicks not recorded as measured."
    } elseif ($exitMin -ne 0) {
        Write-Log "ga4-line-minutes exited $exitMin; affected days stay unmeasured, older files kept."
    } else {
        Write-Log "Done."
    }
} catch {
    Write-Log "ga4-line-minutes could not run: $($_.Exception.Message)"
}
$global:LASTEXITCODE = $exitBeforeMinutes
exit $exitBeforeMinutes
