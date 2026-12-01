# restart_pact.ps1 -- start each day with a fresh PACT (operator request 2026-12-01).
# After a day of robot work PACT answered every click in 30-90 s (01-12: one item spent 12 min clearing old tabs).
# Run by the SYSTEM task PACT-DailyRestart. It never cuts into a robot: it takes the same lock the robots use
# (Global\PACT_UI_BUSY) and waits up to 60 min for it, so PMR and dispatch runs wait while PACT restarts.
$log = "C:\pact\logs\restart_pact.log"
function L($m) { "$(Get-Date -Format s)  $m" | Out-File -Append -Encoding utf8 $log }

$m = New-Object System.Threading.Mutex($false, "Global\PACT_UI_BUSY")
try { $got = $m.WaitOne([TimeSpan]::FromMinutes(60)) } catch [System.Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { L "PACT busy with a robot for 60 min - restart skipped today"; exit }
try {
    $old = Get-Process PACT.VIEW -ErrorAction SilentlyContinue
    L ("PACT free - restarting (was running since " + (($old | % { $_.StartTime }) -join ',') + ")")
    $old | Stop-Process -Force
    Start-Sleep 5
    Start-ScheduledTask -TaskName PACT-Launch                      # starts PACT in Administrator's desktop session
    $p = $null
    for ($i = 0; $i -lt 60; $i++) { Start-Sleep 2; $p = Get-Process PACT.VIEW -ErrorAction SilentlyContinue; if ($p) { break } }
    if (-not $p) { L "PACT did not start"; exit }
    Start-Sleep 60                                                 # let PACT finish loading before a robot drives it
    # Is PACT signed in? Ask from inside the desktop session (this SYSTEM task cannot see its windows).
    Remove-Item C:\pact\logs\pact_probe.txt -ErrorAction SilentlyContinue
    Start-ScheduledTask -TaskName PACT-Probe
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep 2; if (Test-Path C:\pact\logs\pact_probe.txt) { break } }
    $probe = Get-Content C:\pact\logs\pact_probe.txt -ErrorAction SilentlyContinue | Select-Object -First 1
    L ("PACT restarted (pid " + $p.Id + "): " + $probe)
} finally {
    if ($got) { $m.ReleaseMutex() }
}
