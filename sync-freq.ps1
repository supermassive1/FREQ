$ErrorActionPreference = "Stop"

$repoSlug     = "supermassive1/FREQ"
$downloadsDir = Join-Path $env:USERPROFILE "Downloads"
$repoDir      = "C:\Users\IanPe\freq-repo"
$runDir       = Join-Path $downloadsDir "freq-latest"

if (-not (Test-Path (Join-Path $repoDir ".git"))) {
    Write-Error "Git repository not found at $repoDir"
    exit 1
}

# Capture current PowerShell window monitor & position so the monitor window opens on the same display.
$targetX = $null
$targetY = $null
$targetW = 980
$targetH = 620
try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
    if (-not ("FreqWinPos" -as [type])) {
        Add-Type -TypeDefinition '
using System;
using System.Runtime.InteropServices;
public static class FreqWinPos {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
}
'
    }
    $origHwnd = [FreqWinPos]::GetForegroundWindow()
    if ($origHwnd -eq [IntPtr]::Zero -or -not [FreqWinPos]::IsWindowVisible($origHwnd)) {
        $origHwnd = [FreqWinPos]::GetConsoleWindow()
    }
    $rect = New-Object FreqWinPos+RECT
    if ($origHwnd -ne [IntPtr]::Zero -and [FreqWinPos]::GetWindowRect($origHwnd, [ref]$rect)) {
        $winRect = [System.Drawing.Rectangle]::FromLTRB($rect.Left, $rect.Top, $rect.Right, $rect.Bottom)
        $screen  = [System.Windows.Forms.Screen]::FromRectangle($winRect)
        $wa      = $screen.WorkingArea
        $targetW = [math]::Min(980, [math]::Max(700, $wa.Width - 60))
        $targetH = [math]::Min(620, [math]::Max(460, $wa.Height - 80))

        $candX = $rect.Left + 44
        $candY = $rect.Top + 44
        $maxX  = $wa.Right - $targetW - 20
        $maxY  = $wa.Bottom - $targetH - 20
        $targetX = [math]::Max($wa.Left + 20, [math]::Min($candX, $maxX))
        $targetY = [math]::Max($wa.Top + 20, [math]::Min($candY, $maxY))
    }
} catch {}

# Step 1: Locate newest freq-v*-cloud*.zip in Downloads
Write-Host "[1/4] Scanning $downloadsDir for freq-v*-cloud*.zip..." -ForegroundColor Cyan
$zip = Get-ChildItem -Path $downloadsDir -Filter "freq-v*-cloud*.zip" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if (-not $zip) {
    Write-Error "No freq-v*-cloud.zip found in $downloadsDir"
    exit 1
}
$zipSizeKb = [math]::Round($zip.Length / 1KB, 1)
Write-Host "      Selected archive: $($zip.Name) ($zipSizeKb KB, modified $($zip.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')))" -ForegroundColor Green

# Step 2: Pull latest origin/main, extract archive & sync into local repo
# (preserving .git, src-tauri\Cargo.lock, and the repo's .github\workflows\build-windows.yml)
Write-Host "[2/4] Pulling origin/main, extracting archive, and syncing into $repoDir..." -ForegroundColor Cyan

Push-Location $repoDir
try {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    git pull --rebase --autostash origin main 2>&1 | Out-Null
    $pullExit = $LASTEXITCODE
    if ($pullExit -ne 0) {
        if ((Test-Path (Join-Path $repoDir ".git\rebase-merge")) -or (Test-Path (Join-Path $repoDir ".git\rebase-apply"))) {
            git rebase --abort 2>&1 | Out-Null
        }
        Write-Host "      Note: git pull origin main exited $pullExit; continuing with local repo state." -ForegroundColor Yellow
    } else {
        Write-Host "      Synced local repo with origin/main." -ForegroundColor Gray
    }
    $ErrorActionPreference = $prevEap
} finally {
    Pop-Location
}

$tmp = Join-Path $env:TEMP "freq-extract"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive -LiteralPath $zip.FullName -DestinationPath $tmp -Force

$preserveRelPaths = @(
    "src-tauri\Cargo.lock",
    ".github\workflows\build-windows.yml",
    "README.md",
    "LICENSE",
    "LICENSE.md",
    "LICENSE.txt",
    "SECURITY.md"
)
$preserveDir = Join-Path $env:TEMP "freq-preserve"
if (Test-Path $preserveDir) { Remove-Item $preserveDir -Recurse -Force }
New-Item -ItemType Directory -Path $preserveDir -Force | Out-Null

$preservedList = @()
foreach ($rel in $preserveRelPaths) {
    $srcPath = Join-Path $repoDir $rel
    if (Test-Path $srcPath) {
        $bakPath = Join-Path $preserveDir $rel
        $bakParent = Split-Path -Parent $bakPath
        if (-not (Test-Path $bakParent)) { New-Item -ItemType Directory -Path $bakParent -Force | Out-Null }
        Copy-Item $srcPath $bakPath -Force
        $preservedList += $rel
    }
}

foreach ($folder in @("src-tauri", "ui", ".github", "installer")) {
    $target = Join-Path $repoDir $folder
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
}

$sourceRoot = Join-Path $tmp "freq"
if (-not (Test-Path $sourceRoot)) { $sourceRoot = $tmp }
Copy-Item -Path "$sourceRoot\*" -Destination $repoDir -Recurse -Force

$restoredVisible = @()
foreach ($rel in $preservedList) {
    $bakPath = Join-Path $preserveDir $rel
    $dstPath = Join-Path $repoDir $rel
    $dstParent = Split-Path -Parent $dstPath
    if (-not (Test-Path $dstParent)) { New-Item -ItemType Directory -Path $dstParent -Force | Out-Null }
    Copy-Item $bakPath $dstPath -Force
    if ($rel -ne "src-tauri\Cargo.lock") {
        $restoredVisible += $rel
    }
}
if (Test-Path $preserveDir) { Remove-Item $preserveDir -Recurse -Force }
if ($restoredVisible.Count -gt 0) {
    Write-Host "      Preserved repo files: $($restoredVisible -join ', ')" -ForegroundColor Green
}

$version = "latest"
$tomlPath = Join-Path $repoDir "src-tauri\Cargo.toml"
if (Test-Path $tomlPath) {
    $tomlText = Get-Content $tomlPath -Raw
    if ($tomlText -match 'version\s*=\s*"([^"]+)"') {
        $version = $Matches[1]
    }
}
$tag = "v$version"
Write-Host "      Synced source tree for FREQ $tag (Cargo.toml version: $version)." -ForegroundColor Green

# Step 3: Commit & push to GitHub (or dispatch workflow_dispatch if tree is unchanged)
Write-Host "[3/4] Committing and pushing to $repoSlug (branch: main)..." -ForegroundColor Cyan
$pushStart = (Get-Date).ToUniversalTime().AddSeconds(-5)
$didPush   = $false
$headSha   = ""
$prevRunId = $null

$prevJson = gh run list --repo $repoSlug --workflow="build-windows.yml" --branch main --limit 1 --json databaseId 2>$null
if ($prevJson) {
    $prevObj = $prevJson | ConvertFrom-Json | Select-Object -First 1
    if ($prevObj) { $prevRunId = $prevObj.databaseId }
}

Push-Location $repoDir
try {
    git add -A
    $changes = @(git status --porcelain)
    if ($changes.Count -gt 0) {
        Write-Host "      Staged $($changes.Count) changed path(s). Committing and pushing..." -ForegroundColor Gray
        $label = [System.IO.Path]::GetFileNameWithoutExtension($zip.Name)
        git commit -m "Update: $label"
        git push origin main
        $didPush = $true
        Write-Host "      git push origin main succeeded." -ForegroundColor Green
    } else {
        Write-Host "      Working tree matches origin/main (0 file diffs). Triggering manual workflow_dispatch..." -ForegroundColor Yellow
        gh workflow run "build-windows.yml" --repo $repoSlug --ref main
        Write-Host "      Dispatched build-windows.yml on branch main." -ForegroundColor Green
    }
    $headSha = (git rev-parse HEAD).Trim()
    Write-Host "      HEAD commit: $($headSha.Substring(0, [math]::Min(12, $headSha.Length)))" -ForegroundColor Gray
} finally {
    Pop-Location
}

# Step 4: Locate the newly created GitHub Actions workflow run ID
Write-Host "[4/4] Polling GitHub Actions for new build-windows.yml run ID..." -ForegroundColor Cyan
Start-Sleep -Seconds 3

$runId = $null
for ($i = 0; $i -lt 30; $i++) {
    $runsJson = gh run list --repo $repoSlug --workflow="build-windows.yml" --branch main --limit 5 --json databaseId,headSha,createdAt,status,conclusion,event 2>$null
    if ($runsJson) {
        $runs = $runsJson | ConvertFrom-Json
        $match = $null
        if ($didPush -and $headSha) {
            $match = $runs | Where-Object {
                $_.headSha -eq $headSha -and ($null -eq $prevRunId -or $_.databaseId -ne $prevRunId)
            } | Select-Object -First 1
        } else {
            $match = $runs | Where-Object {
                ($null -eq $prevRunId -or $_.databaseId -ne $prevRunId) -and ([DateTime]$_.createdAt).ToUniversalTime() -ge $pushStart
            } | Select-Object -First 1
        }
        if ($match) {
            $runId = $match.databaseId
            Write-Host "      Found Run #$runId (event: $($match.event), status: $($match.status))" -ForegroundColor Green
            break
        }
    }
    Start-Sleep -Seconds 2
}

if (-not $runId) {
    Write-Error "Timed out waiting for GitHub Actions to create a new run for $tag. Check https://github.com/$repoSlug/actions"
    exit 1
}

$runUrl = "https://github.com/$repoSlug/actions/runs/$runId"
Write-Host "      Run URL: $runUrl" -ForegroundColor Cyan
Write-Host "      Opening GitHub Actions Build Monitor window..." -ForegroundColor Cyan

$posBlock = ""
if ($null -ne $targetX -and $null -ne $targetY) {
    $posBlock = @"
try {
    Start-Sleep -Milliseconds 120
    if (-not ("FreqWinMove" -as [type])) {
        Add-Type -TypeDefinition '
using System;
using System.Runtime.InteropServices;
public static class FreqWinMove {
    [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
}
'
    }
    `$hwnd = [FreqWinMove]::GetConsoleWindow()
    if (`$hwnd -eq [IntPtr]::Zero -or -not [FreqWinMove]::IsWindowVisible(`$hwnd)) {
        `$hwnd = [FreqWinMove]::GetForegroundWindow()
    }
    if (`$hwnd -ne [IntPtr]::Zero) {
        [void][FreqWinMove]::SetWindowPos(`$hwnd, [IntPtr]::Zero, $targetX, $targetY, $targetW, $targetH, 0x0040)
    }
} catch {}
"@
}

# Write technical monitor script and launch it in a second PowerShell window
$monitorScriptPath = Join-Path $env:TEMP "freq-build-monitor.ps1"
$monitorScript = @"
`$ErrorActionPreference = "Continue"
`$Host.UI.RawUI.WindowTitle = "FREQ $tag Build Monitor (Run #$runId)"
$posBlock
`$repoSlug = "$repoSlug"
`$runId    = $runId
`$tag      = "$tag"
`$runDir   = "$runDir"
`$runUrl   = "$runUrl"

`$buildStart    = Get-Date
`$runStatus     = "queued"
`$runConclusion = ""
`$pollErrors    = 0
`$lastError     = ""

while (`$runStatus -ne "completed") {
    `$pollTime = (Get-Date).ToString("HH:mm:ss")
    `$rawOut   = & gh run view `$runId --repo `$repoSlug --json status,conclusion,event,createdAt,updatedAt,headSha,jobs 2>&1
    `$ghExit   = `$LASTEXITCODE

    if (`$ghExit -ne 0) {
        `$pollErrors++
        `$lastError = (`$rawOut | Out-String).Trim()
        Clear-Host
        Write-Host "FREQ `$tag Build Monitor | Run #`$runId | Poll Error #`$pollErrors at `$pollTime" -ForegroundColor Red
        Write-Host "URL: `$runUrl" -ForegroundColor DarkGray
        Write-Host ("-" * 96) -ForegroundColor DarkGray
        Write-Host "gh run view failed (exit code `$ghExit):" -ForegroundColor Red
        Write-Host `$lastError -ForegroundColor Yellow
        Start-Sleep -Seconds 4
        continue
    }

    `$pollErrors = 0
    `$lastError  = ""
    `$data = (`$rawOut | Out-String) | ConvertFrom-Json
    `$runStatus     = `$data.status
    `$runConclusion = `$data.conclusion
    `$job           = `$data.jobs | Select-Object -First 1

    `$elapsed    = (Get-Date) - `$buildStart
    `$elapsedStr = "{0:mm\:ss}" -f `$elapsed
    `$shortSha   = if (`$data.headSha) { `$data.headSha.Substring(0, [math]::Min(10, `$data.headSha.Length)) } else { "unknown" }

    # Query detailed runner / job info from GitHub API when queued or starting
    `$runnerName  = ""
    `$jobLabels   = ""
    `$jobStatus   = if (`$job) { `$job.status } else { "pending" }
    `$jobId      = if (`$job) { `$job.databaseId } else { `$null }
    `$otherActive = @()

    if (`$runStatus -ne "completed" -and (`$runStatus -eq "queued" -or `$jobStatus -eq "queued" -or -not (`$job -and `$job.steps))) {
        try {
            `$apiJobs = gh api "repos/`$repoSlug/actions/runs/`$runId/jobs" 2>`$null | ConvertFrom-Json
            if (`$apiJobs -and `$apiJobs.jobs -and `$apiJobs.jobs.Count -gt 0) {
                `$j0 = `$apiJobs.jobs[0]
                if (`$j0.runner_name) { `$runnerName = `$j0.runner_name }
                if (`$j0.status)      { `$jobStatus  = `$j0.status }
                if (`$j0.labels)      { `$jobLabels  = (`$j0.labels -join ", ") }
            }
        } catch {}

        try {
            `$activeRaw = gh run list --repo `$repoSlug --limit 10 --json databaseId,status,workflowName,createdAt 2>`$null
            if (`$activeRaw) {
                `$otherActive = @((`$activeRaw | ConvertFrom-Json) | Where-Object {
                    `$_.databaseId -ne `$runId -and (`$_.status -eq "queued" -or `$_.status -eq "in_progress" -or `$_.status -eq "waiting")
                })
            }
        } catch {}
    }

    Clear-Host
    if (`$job -and `$job.steps -and `$job.steps.Count -gt 0) {
        `$steps      = `$job.steps
        `$total      = [math]::Max(1, `$steps.Count)
        `$done       = (`$steps | Where-Object { `$_.status -eq "completed" }).Count
        `$overallPct = [math]::Floor((`$done / `$total) * 100)
        `$barLen     = 24
        `$filled     = [math]::Round((`$overallPct / 100) * `$barLen)
        `$bar        = ("#" * `$filled) + ("-" * (`$barLen - `$filled))

        Write-Host ("FREQ `$tag | Run #{0} | [{1}] {2,3}% ({3}/{4} steps) | Elapsed: {5}" -f `$runId, `$bar, `$overallPct, `$done, `$total, `$elapsedStr) -ForegroundColor Cyan
        Write-Host ("Run Status: {0} | Job Status: {1} | Event: {2} | Commit: {3} | Updated: {4}" -f `$runStatus, `$jobStatus, `$data.event, `$shortSha, `$pollTime) -ForegroundColor Gray
        Write-Host ("URL: {0}" -f `$runUrl) -ForegroundColor DarkGray
        Write-Host ("-" * 96) -ForegroundColor DarkGray

        foreach (`$s in `$steps) {
            `$name = `$s.name
            if (`$s.status -eq "completed") {
                `$dur = ""
                if (`$s.startedAt -and `$s.completedAt) {
                    `$sec = [math]::Max(0, [int](([DateTime]::Parse(`$s.completedAt) - [DateTime]::Parse(`$s.startedAt)).TotalSeconds))
                    `$dur = " ({0}s)" -f `$sec
                }
                if (`$s.conclusion -eq "failure") {
                    Write-Host ("  [FAIL] {0}{1}" -f `$name, `$dur) -ForegroundColor Red
                } elseif (`$s.conclusion -eq "skipped") {
                    Write-Host ("  [SKIP] {0}" -f `$name) -ForegroundColor DarkGray
                } elseif (`$s.conclusion -eq "cancelled") {
                    Write-Host ("  [CANC] {0}{1}" -f `$name, `$dur) -ForegroundColor Yellow
                } else {
                    Write-Host ("  [DONE] {0}{1}" -f `$name, `$dur) -ForegroundColor Green
                }
            } elseif (`$s.status -eq "in_progress") {
                `$sec = 0
                if (`$s.startedAt) {
                    `$sec = [math]::Max(0, [int](([DateTime]::UtcNow - [DateTime]::Parse(`$s.startedAt).ToUniversalTime()).TotalSeconds))
                }
                Write-Host ("  [RUN ] {0} ({1}s elapsed)" -f `$name, `$sec) -ForegroundColor Yellow
            } else {
                Write-Host ("  [WAIT] {0}" -f `$name) -ForegroundColor DarkGray
            }
        }
    } else {
        Write-Host ("FREQ `$tag | Run #{0} | Run Status: {1} | Job Status: {2} | Elapsed: {3}" -f `$runId, `$runStatus, `$jobStatus, `$elapsedStr) -ForegroundColor Cyan
        Write-Host ("Event: {0} | Commit: {1} | Polled: {2}" -f `$data.event, `$shortSha, `$pollTime) -ForegroundColor Gray
        Write-Host ("URL: {0}" -f `$runUrl) -ForegroundColor DarkGray
        Write-Host ("-" * 96) -ForegroundColor DarkGray
        `$runnerReqDisplay  = if (`$jobLabels)  { `$jobLabels }  else { "windows-latest" }
        `$runnerAsgnDisplay = if (`$runnerName) { `$runnerName } else { "(none yet - waiting for GitHub Actions runner allocation)" }
        Write-Host ("Runner requested : {0}" -f `$runnerReqDisplay) -ForegroundColor Gray
        Write-Host ("Runner assigned  : {0}" -f `$runnerAsgnDisplay) -ForegroundColor Yellow
        Write-Host ("Job createdAt    : {0}" -f `$data.createdAt) -ForegroundColor Gray
        Write-Host ("Job updatedAt    : {0}" -f `$data.updatedAt) -ForegroundColor Gray

        if (`$otherActive.Count -gt 0) {
            Write-Host ""
            Write-Host "Other active/queued runs on `$repoSlug (may be blocking runner slot):" -ForegroundColor Yellow
            foreach (`$o in `$otherActive) {
                Write-Host ("  - Run #{0} | {1} | status: {2} | created: {3}" -f `$o.databaseId, `$o.workflowName, `$o.status, `$o.createdAt) -ForegroundColor Yellow
            }
            Write-Host "Tip: Cancel stuck earlier runs with: gh run cancel <run_id> --repo `$repoSlug" -ForegroundColor DarkGray
        } else {
            Write-Host "Other active runs: 0 (no other runs on `$repoSlug are blocking this job)" -ForegroundColor DarkGray
        }

        if (`$elapsed.TotalSeconds -ge 60) {
            Write-Host ""
            Write-Host "DIAGNOSTIC: Job has been queued for over 60 seconds with no runner assigned." -ForegroundColor Red
            Write-Host "Possible causes on GitHub Actions:" -ForegroundColor Yellow
            Write-Host "  1. GitHub-hosted 'windows-latest' runner queue backlog (check https://www.githubstatus.com/)" -ForegroundColor Gray
            Write-Host "  2. GitHub Actions monthly minutes or spending limit reached (Settings -> Billing -> Actions)" -ForegroundColor Gray
            Write-Host "  3. Concurrent job limit hit across other repositories on your GitHub account" -ForegroundColor Gray
            Write-Host "  4. Open `$runUrl in your browser to inspect GitHub's exact queue banner." -ForegroundColor Gray
        }
    }

    if (`$runStatus -ne "completed") { Start-Sleep -Seconds 2 }
}

Write-Host ""
if (`$runConclusion -ne "success") {
    try { [console]::beep(400, 300) } catch {}
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host "  BUILD FAILED | Run #`$runId | Conclusion: `$runConclusion" -ForegroundColor Red
    Write-Host "  URL: `$runUrl" -ForegroundColor Red
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host "Fetching failed step logs from GitHub Actions..." -ForegroundColor Yellow
    gh run view `$runId --repo `$repoSlug --log-failed | Select-Object -Last 60
    Write-Host ""
    Read-Host "Press Enter to close this monitor window"
    exit 1
}

try { [console]::beep(880, 160); [console]::beep(1175, 220) } catch {}
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  BUILD SUCCEEDED | FREQ `$tag published to GitHub Releases" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green

Write-Host "Stopping any running freq.exe process..." -ForegroundColor Cyan
taskkill /F /IM freq.exe /T 2>`$null | Out-Null
`$tries = 0
while ((Get-Process freq -ErrorAction SilentlyContinue) -and `$tries -lt 15) {
    Start-Sleep -Milliseconds 300
    `$tries++
}
Start-Sleep -Milliseconds 500

Write-Host "Downloading freq.exe for release `$tag into `$runDir..." -ForegroundColor Cyan
if (Test-Path `$runDir) { Remove-Item `$runDir -Recurse -Force }
New-Item -ItemType Directory -Path `$runDir -Force | Out-Null

`$downloaded = `$false
for (`$attempt = 1; `$attempt -le 6; `$attempt++) {
    gh release download `$tag --repo `$repoSlug --pattern "freq.exe" --dir `$runDir --clobber 2>`$null
    if (`$LASTEXITCODE -eq 0 -and (Test-Path (Join-Path `$runDir "freq.exe"))) {
        `$downloaded = `$true
        break
    }
    Write-Host "  Release asset freq.exe not ready yet (attempt `$attempt/6)..." -ForegroundColor Yellow
    Start-Sleep -Seconds 3
}

`$exe = Get-ChildItem -Path `$runDir -Recurse -Filter "freq.exe" | Select-Object -First 1
if (-not `$downloaded -or -not `$exe) {
    Write-Host "ERROR: freq.exe was not found in GitHub Release `$tag." -ForegroundColor Red
    Read-Host "Press Enter to close"
    exit 1
}

Write-Host "Launching `$(`$exe.FullName)..." -ForegroundColor Green
Start-Process `$exe.FullName
Write-Host "Done. Closing monitor window in 5 seconds..." -ForegroundColor DarkGray
Start-Sleep -Seconds 5
"@

Set-Content -Path $monitorScriptPath -Value $monitorScript -Encoding UTF8
Start-Process powershell.exe -ArgumentList "-ExecutionPolicy", "Bypass", "-File", "`"$monitorScriptPath`""
