Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

try {
    Add-Type -Namespace DwmApi -Name Native -MemberDefinition @'
[DllImport("dwmapi.dll", PreserveSig = true)]
public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
'@
} catch {}

# Dark palette
$cBg      = [System.Drawing.ColorTranslator]::FromHtml("#141418")
$cSurface = [System.Drawing.ColorTranslator]::FromHtml("#1E1E24")
$cHeader  = [System.Drawing.ColorTranslator]::FromHtml("#25252E")
$cBorder  = [System.Drawing.ColorTranslator]::FromHtml("#343442")
$cSelect  = [System.Drawing.ColorTranslator]::FromHtml("#2D3A4F")
$cText    = [System.Drawing.Color]::White
$cMuted   = [System.Drawing.Color]::FromArgb(195, 195, 208)
$cAccent  = [System.Drawing.ColorTranslator]::FromHtml("#3B82F6")
$cOk      = [System.Drawing.Color]::FromArgb(74, 222, 128)
$cPending = [System.Drawing.Color]::FromArgb(251, 191, 36)
$cErr     = [System.Drawing.Color]::FromArgb(248, 113, 113)

$defaultWatch = Join-Path $env:USERPROFILE "Downloads"
$autoRepo     = Join-Path $env:USERPROFILE "freq-repo"
$defaultRepo  = if ($env:FREQ_REPO_DIR) { $env:FREQ_REPO_DIR }
                elseif (Test-Path (Join-Path $autoRepo ".git")) { $autoRepo }
                else { $PSScriptRoot }
$repoSlug     = "supermassive1/FREQ"
$pattern      = "freq-v*-cloud*.zip"

function Get-FunStepLabel {
    param([string]$RawName)
    if ($RawName -match "Set up job")            { return "Plugging in speakers" }
    if ($RawName -match "Post Checkout")         { return "Hanging up the headphones" }
    if ($RawName -match "Checkout repository")   { return "Putting on headphones" }
    if ($RawName -match "Post Cache")            { return "Backing up the studio tape" }
    if ($RawName -match "Cache Rust")            { return "Checking mixer knobs and volume" }
    if ($RawName -match "Build FREQ release")    { return "Pressing the vinyl master (freq.exe)" }
    if ($RawName -match "Setup\.exe|Portable")   { return "Printing sleeve art & shrink-wrap" }
    if ($RawName -match "Publish GitHub")        { return "Dropping the album on shelves" }
    return $RawName
}

function Format-Span {
    param([double]$Seconds)
    if ($Seconds -lt 0) { $Seconds = 0 }
    return ([TimeSpan]::FromSeconds([math]::Floor($Seconds))).ToString("mm\:ss")
}

$script:remoteTags    = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$script:remoteCommits = @()
$script:remoteChecked = $false
$script:remoteOk      = $false
$script:commitsOk     = $false
$script:lastSnapshot  = ""
$script:activeView    = "archives"   # archives | commits

$script:phase          = "idle"      # idle | pushing | polling | downloading
$script:activeJob      = $null
$script:activeTag      = ""
$script:activeRepo     = ""
$script:activeRunId    = $null
$script:skipLaunchRun  = $false
$script:phaseStart     = Get-Date
$script:pollTick       = 0
$script:estTotalSec    = 260
$script:lastLoggedStep = ""
$script:pollErrors     = 0
$script:maxPollErrors  = 3

function Style-DarkButton {
    param($Btn, [switch]$Primary)
    $Btn.FlatStyle = "Flat"
    $Btn.FlatAppearance.BorderSize = 1
    if ($Primary) {
        $Btn.BackColor = $cAccent
        $Btn.ForeColor = [System.Drawing.Color]::White
        $Btn.FlatAppearance.BorderColor = $cAccent
        $Btn.FlatAppearance.MouseOverBackColor = [System.Drawing.ColorTranslator]::FromHtml("#2563EB")
    } else {
        $Btn.BackColor = $cHeader
        $Btn.ForeColor = [System.Drawing.Color]::White
        $Btn.FlatAppearance.BorderColor = $cBorder
        $Btn.FlatAppearance.MouseOverBackColor = [System.Drawing.ColorTranslator]::FromHtml("#30303C")
    }
    $Btn.Cursor = [System.Windows.Forms.Cursors]::Hand
}

function Set-Progress {
    param([int]$Percent, [string]$StepText, [string]$EtaText)
    if ($Percent -lt 0) { $Percent = 0 }
    if ($Percent -gt 100) { $Percent = 100 }
    $lblStep.Text = $StepText
    $lblEta.Text  = $EtaText
    $barFill.Width = [int][math]::Round(($barTrack.Width * $Percent) / 100.0)
}

$script:logDir = Join-Path ($(if ($PSScriptRoot) { $PSScriptRoot } else { Join-Path $autoRepo "tools" })) "logs"
$script:logFile = Join-Path $script:logDir ("freq-sync-" + (Get-Date).ToString("yyyy-MM-dd") + ".log")

function Add-Log {
    param([string]$Line)
    $stamp = (Get-Date).ToString("HH:mm:ss")
    $entry = "[$stamp] $Line"
    $txtLog.AppendText("$entry`r`n")
    $txtLog.SelectionStart = $txtLog.TextLength
    $txtLog.ScrollToCaret()
    try {
        if (-not (Test-Path -LiteralPath $script:logDir)) { New-Item -ItemType Directory -Path $script:logDir -Force | Out-Null }
        Add-Content -LiteralPath $script:logFile -Value $entry -Encoding UTF8
    } catch {}
}

function Get-FailedRunLog {
    param([string]$RunId)
    if (-not $RunId) {
        $rj = gh run list --repo $repoSlug --workflow="build-windows.yml" --status failure --limit 1 --json databaseId 2>$null
        if ($LASTEXITCODE -eq 0 -and $rj) {
            $RunId = (($rj | ConvertFrom-Json) | Select-Object -First 1).databaseId
        }
    }
    if (-not $RunId) { return "No failed build-windows.yml run found." }
    $raw = gh run view $RunId --repo $repoSlug --log-failed 2>&1 | Out-String
    $clean = $raw -replace '(\x1B|\^\[)\[[0-9;]*[A-Za-z]', ''
    if (-not $clean.Trim()) { return "Run #$RunId returned no failure log output." }
    return "=== Run #$RunId failed log ===`r`n$clean"
}

function Show-LogsDialog {
    $dlg = New-Object System.Windows.Forms.Form
    $dlg.Text = "FREQ Sync Logs"
    $dlg.Size = New-Object System.Drawing.Size(860, 560)
    $dlg.StartPosition = "CenterParent"
    $dlg.BackColor = $cBg
    $dlg.ForeColor = $cText
    $dlg.Font = New-Object System.Drawing.Font("Segoe UI", 9)

    $tb = New-Object System.Windows.Forms.TextBox
    $tb.Multiline = $true; $tb.ReadOnly = $true; $tb.ScrollBars = "Both"; $tb.WordWrap = $false
    $tb.Location = New-Object System.Drawing.Point(12, 12)
    $tb.Size = New-Object System.Drawing.Size(820, 460)
    $tb.Anchor = "Top,Bottom,Left,Right"
    $tb.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#111116")
    $tb.ForeColor = [System.Drawing.Color]::White
    $tb.Font = New-Object System.Drawing.Font("Consolas", 8.5)
    $tb.Text = $txtLog.Text

    $bFetch = New-Object System.Windows.Forms.Button
    $bFetch.Text = "Fetch Latest Run Failure Log"; $bFetch.Location = New-Object System.Drawing.Point(12, 482); $bFetch.Size = New-Object System.Drawing.Size(210, 32); $bFetch.Anchor = "Bottom,Left"; Style-DarkButton $bFetch -Primary
    $bCopy  = New-Object System.Windows.Forms.Button
    $bCopy.Text = "Copy All"; $bCopy.Location = New-Object System.Drawing.Point(230, 482); $bCopy.Size = New-Object System.Drawing.Size(95, 32); $bCopy.Anchor = "Bottom,Left"; Style-DarkButton $bCopy
    $bDir   = New-Object System.Windows.Forms.Button
    $bDir.Text = "Open Logs Folder"; $bDir.Location = New-Object System.Drawing.Point(333, 482); $bDir.Size = New-Object System.Drawing.Size(130, 32); $bDir.Anchor = "Bottom,Left"; Style-DarkButton $bDir
    $bClose = New-Object System.Windows.Forms.Button
    $bClose.Text = "Close"; $bClose.Location = New-Object System.Drawing.Point(742, 482); $bClose.Size = New-Object System.Drawing.Size(90, 32); $bClose.Anchor = "Bottom,Right"; Style-DarkButton $bClose

    $bFetch.Add_Click({
        $bFetch.Enabled = $false; $bFetch.Text = "Fetching..."
        try {
            $out = Get-FailedRunLog $script:activeRunId
            $tb.AppendText("`r`n$out`r`n")
            $tb.SelectionStart = $tb.TextLength; $tb.ScrollToCaret()
            Add-Log $out
        } catch {
            $tb.AppendText("`r`nERROR fetching log: $($_.Exception.Message)`r`n")
        }
        $bFetch.Text = "Fetch Latest Run Failure Log"; $bFetch.Enabled = $true
    })
    $lblToast = New-Object System.Windows.Forms.Label
    $lblToast.Text = ""; $lblToast.AutoSize = $true; $lblToast.ForeColor = $cOk
    $lblToast.Location = New-Object System.Drawing.Point(475, 490); $lblToast.Anchor = "Bottom,Left"
    $toastTimer = New-Object System.Windows.Forms.Timer; $toastTimer.Interval = 2500
    $toastTimer.Tag = $lblToast; $toastTimer.Add_Tick({ param($s,$e) $s.Stop(); if ($s.Tag) { $s.Tag.Text = "" } }); $dlg.Add_FormClosing({ $toastTimer.Stop(); $toastTimer.Dispose() })
    $bCopy.Add_Click({
        if ($tb.Text) {
            [System.Windows.Forms.Clipboard]::SetText($tb.Text)
            $lblToast.Text = "Logs successfully copied."
            $toastTimer.Stop(); $toastTimer.Start()
        }
    })
    $bDir.Add_Click({
        if (-not (Test-Path -LiteralPath $script:logDir)) { New-Item -ItemType Directory -Path $script:logDir -Force | Out-Null }
        Start-Process explorer.exe $script:logDir
    })
    $bClose.Add_Click({ $dlg.Close() })

    $dlg.Controls.AddRange(@($tb, $bFetch, $bCopy, $bDir, $lblToast, $bClose))
    $dlg.Add_Shown({ try { $dark = 1; [void][DwmApi.Native]::DwmSetWindowAttribute($dlg.Handle, 20, [ref]$dark, 4) } catch {} }); $dlg.Add_Shown({ try { $dark = 1; [void][DwmApi.Native]::DwmSetWindowAttribute($dlg.Handle, 20, [ref]$dark, 4) } catch {} }); [void]$dlg.ShowDialog($form)
}
function Update-RemoteData {
    $script:remoteTags.Clear()
    $script:remoteCommits = @()
    $script:remoteOk = $false
    $script:commitsOk = $false

    try {
        if (Get-Command gh -ErrorAction SilentlyContinue) {
            $json = gh release list --repo $repoSlug --limit 100 --json tagName 2>$null
            if ($LASTEXITCODE -eq 0 -and $json) {
                foreach ($r in ($json | ConvertFrom-Json)) {
                    if ($r.tagName) { [void]$script:remoteTags.Add($r.tagName) }
                }
                $script:remoteOk = $true
            }
            $cJson = gh api "repos/$repoSlug/commits?sha=main&per_page=25" 2>$null
            if ($LASTEXITCODE -eq 0 -and $cJson) {
                $script:remoteCommits = New-Object System.Collections.ArrayList; foreach ($entry in ($cJson | ConvertFrom-Json)) { [void]$script:remoteCommits.Add($entry) }
                $script:commitsOk = $true
            }
        }
        if (-not $script:remoteOk) {
            $resp = Invoke-RestMethod -Uri "https://api.github.com/repos/$repoSlug/releases?per_page=100" `
                -Headers @{ "User-Agent" = "FREQ-Sync-Hub" } -TimeoutSec 8
            foreach ($r in $resp) {
                if ($r.tag_name) { [void]$script:remoteTags.Add($r.tag_name) }
            }
            $script:remoteOk = $true
        }
        if (-not $script:commitsOk) {
            $cResp = Invoke-RestMethod -Uri "https://api.github.com/repos/$repoSlug/commits?sha=main&per_page=25" `
                -Headers @{ "User-Agent" = "FREQ-Sync-Hub" } -TimeoutSec 8
            $script:remoteCommits = New-Object System.Collections.ArrayList; foreach ($entry in $cResp) { [void]$script:remoteCommits.Add($entry) }
            $script:commitsOk = $true
        }
    } catch {}
    $script:remoteChecked = $true
}

function Get-ArchiveVersion {
    param([string]$FileName)
    if ($FileName -match '(?i)freq-(v?\d+\.\d+\.\d+)') {
        $v = $Matches[1].ToLowerInvariant()
        if (-not $v.StartsWith("v")) { $v = "v$v" }
        return $v
    }
    return $null
}

$form = New-Object System.Windows.Forms.Form
$form.Text = "FREQ Sync Hub"
$form.Size = New-Object System.Drawing.Size(850, 645)
$form.MinimumSize = New-Object System.Drawing.Size(720, 540)
$form.StartPosition = "CenterScreen"
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$form.BackColor = $cBg
$form.ForeColor = $cText

# Watch folder bar
$lblWatch = New-Object System.Windows.Forms.Label
$lblWatch.Text = "Watch folder:"
$lblWatch.Location = New-Object System.Drawing.Point(14, 17)
$lblWatch.AutoSize = $true
$lblWatch.ForeColor = $cMuted

$txtWatch = New-Object System.Windows.Forms.TextBox
$txtWatch.Text = $defaultWatch
$txtWatch.Location = New-Object System.Drawing.Point(102, 13)
$txtWatch.Size = New-Object System.Drawing.Size(618, 24)
$txtWatch.Anchor = "Top,Left,Right"
$txtWatch.BackColor = $cSurface
$txtWatch.ForeColor = [System.Drawing.Color]::White
$txtWatch.BorderStyle = "FixedSingle"

$btnBrowseWatch = New-Object System.Windows.Forms.Button
$btnBrowseWatch.Text = "Browse..."
$btnBrowseWatch.Location = New-Object System.Drawing.Point(730, 11)
$btnBrowseWatch.Size = New-Object System.Drawing.Size(90, 27)
$btnBrowseWatch.Anchor = "Top,Right"
Style-DarkButton $btnBrowseWatch

# Repo folder bar
$lblRepo = New-Object System.Windows.Forms.Label
$lblRepo.Text = "Repo folder:"
$lblRepo.Location = New-Object System.Drawing.Point(14, 50)
$lblRepo.AutoSize = $true
$lblRepo.ForeColor = $cMuted

$txtRepo = New-Object System.Windows.Forms.TextBox
$txtRepo.Text = $defaultRepo
$txtRepo.Location = New-Object System.Drawing.Point(102, 46)
$txtRepo.Size = New-Object System.Drawing.Size(618, 24)
$txtRepo.Anchor = "Top,Left,Right"
$txtRepo.BackColor = $cSurface
$txtRepo.ForeColor = [System.Drawing.Color]::White
$txtRepo.BorderStyle = "FixedSingle"

$btnBrowseRepo = New-Object System.Windows.Forms.Button
$btnBrowseRepo.Text = "Browse..."
$btnBrowseRepo.Location = New-Object System.Drawing.Point(730, 44)
$btnBrowseRepo.Size = New-Object System.Drawing.Size(90, 27)
$btnBrowseRepo.Anchor = "Top,Right"
Style-DarkButton $btnBrowseRepo

# View switcher buttons
$btnTabArchives = New-Object System.Windows.Forms.Button
$btnTabArchives.Text = "Build Archives"
$btnTabArchives.Location = New-Object System.Drawing.Point(14, 82)
$btnTabArchives.Size = New-Object System.Drawing.Size(130, 28)
Style-DarkButton $btnTabArchives -Primary

$btnTabCommits = New-Object System.Windows.Forms.Button
$btnTabCommits.Text = "GitHub Commits"
$btnTabCommits.Location = New-Object System.Drawing.Point(150, 82)
$btnTabCommits.Size = New-Object System.Drawing.Size(135, 28)
Style-DarkButton $btnTabCommits

# Owner-drawn dark ListView (shared helper for both tabs)
function New-DarkListView {
    $lv = New-Object System.Windows.Forms.ListView
    $lv.View = "Details"
    $lv.FullRowSelect = $true
    $lv.GridLines = $false
    $lv.MultiSelect = $false
    $lv.OwnerDraw = $true
    $lv.BorderStyle = "FixedSingle"
    $lv.BackColor = $cSurface
    $lv.ForeColor = [System.Drawing.Color]::White
    $lv.Location = New-Object System.Drawing.Point(14, 116)
    $lv.Size = New-Object System.Drawing.Size(806, 232)
    $lv.Anchor = "Top,Bottom,Left,Right"

    $lv.Add_DrawColumnHeader({
        param($s, $e)
        $bgBrush = New-Object System.Drawing.SolidBrush($cHeader)
        $linePen = New-Object System.Drawing.Pen($cBorder)
        $e.Graphics.FillRectangle($bgBrush, $e.Bounds)
        $e.Graphics.DrawLine($linePen, $e.Bounds.Left, ($e.Bounds.Bottom - 1), $e.Bounds.Right, ($e.Bounds.Bottom - 1))
        $rect = New-Object System.Drawing.Rectangle(([int]($e.Bounds.X + 8)), [int]$e.Bounds.Y, ([int][math]::Max(1, $e.Bounds.Width - 10)), [int]$e.Bounds.Height)
        $flags = [System.Windows.Forms.TextFormatFlags]::Left -bor [System.Windows.Forms.TextFormatFlags]::VerticalCenter -bor [System.Windows.Forms.TextFormatFlags]::EndEllipsis
        [System.Windows.Forms.TextRenderer]::DrawText($e.Graphics, $e.Header.Text, $s.Font, $rect, [System.Drawing.Color]::White, $flags)
        $bgBrush.Dispose(); $linePen.Dispose()
    })
    $lv.Add_DrawItem({ param($s, $e) $e.DrawDefault = $false })
    $lv.Add_DrawSubItem({
        param($s, $e)
        $rowColor = if ($e.Item.Selected) { $cSelect }
                    elseif ($e.ItemIndex % 2 -eq 1) { [System.Drawing.Color]::FromArgb(26, 26, 32) }
                    else { $cSurface }
        $txtColor = [System.Drawing.Color]::White
        if ($s.Tag -eq "archives") {
            if ($e.ColumnIndex -eq 2) {
                if ($e.SubItem.Text -like "*Pushed*") { $txtColor = $cOk }
                elseif ($e.SubItem.Text -eq "Pending") { $txtColor = $cPending }
                else { $txtColor = [System.Drawing.Color]::LightGray }
            } elseif ($e.ColumnIndex -ge 3) {
                $txtColor = $cMuted
            }
        } else {
            if ($e.ColumnIndex -eq 0) { $txtColor = $cOk }
            elseif ($e.ColumnIndex -ge 2) { $txtColor = $cMuted }
        }
        $bgBrush = New-Object System.Drawing.SolidBrush($rowColor)
        $linePen = New-Object System.Drawing.Pen($cBorder)
        $e.Graphics.FillRectangle($bgBrush, $e.Bounds)
        $e.Graphics.DrawLine($linePen, $e.Bounds.Left, ($e.Bounds.Bottom - 1), $e.Bounds.Right, ($e.Bounds.Bottom - 1))
        $rect = New-Object System.Drawing.Rectangle(([int]($e.Bounds.X + 8)), [int]$e.Bounds.Y, ([int][math]::Max(1, $e.Bounds.Width - 10)), [int]$e.Bounds.Height)
        $flags = [System.Windows.Forms.TextFormatFlags]::Left -bor [System.Windows.Forms.TextFormatFlags]::VerticalCenter -bor [System.Windows.Forms.TextFormatFlags]::EndEllipsis
        [System.Windows.Forms.TextRenderer]::DrawText($e.Graphics, $e.SubItem.Text, $s.Font, $rect, $txtColor, $flags)
        $bgBrush.Dispose(); $linePen.Dispose()
    })
    return $lv
}

$list = New-DarkListView
$list.Tag = "archives"
$null = $list.Columns.Add("Archive", 345)
$null = $list.Columns.Add("Version", 85)
$null = $list.Columns.Add("GitHub", 95)
$null = $list.Columns.Add("Size", 85)
$null = $list.Columns.Add("Downloaded", 170)

$listCommits = New-DarkListView
$listCommits.Tag = "commits"
$listCommits.Visible = $false
$null = $listCommits.Columns.Add("Commit", 85)
$null = $listCommits.Columns.Add("Message", 405)
$null = $listCommits.Columns.Add("Author", 130)
$null = $listCommits.Columns.Add("Date", 160)

# Action row
$chkSkipLaunch = New-Object System.Windows.Forms.CheckBox
$chkSkipLaunch.Text = "Push only (skip download/launch)"
$chkSkipLaunch.Location = New-Object System.Drawing.Point(14, 358)
$chkSkipLaunch.AutoSize = $true
$chkSkipLaunch.Anchor = "Bottom,Left"
$chkSkipLaunch.ForeColor = [System.Drawing.Color]::White

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = "Ready."
$lblStatus.Location = New-Object System.Drawing.Point(14, 383)
$lblStatus.Size = New-Object System.Drawing.Size(360, 20)
$lblStatus.Anchor = "Bottom,Left"
$lblStatus.ForeColor = $cMuted

$btnLogs = New-Object System.Windows.Forms.Button
$btnLogs.Text = "Logs"
$btnLogs.Location = New-Object System.Drawing.Point(382, 362)
$btnLogs.Size = New-Object System.Drawing.Size(93, 32)
$btnLogs.Anchor = "Bottom,Right"
Style-DarkButton $btnLogs
$btnRefresh = New-Object System.Windows.Forms.Button
$btnRefresh.Text = "Refresh"
$btnRefresh.Location = New-Object System.Drawing.Point(485, 362)
$btnRefresh.Size = New-Object System.Drawing.Size(95, 32)
$btnRefresh.Anchor = "Bottom,Right"
Style-DarkButton $btnRefresh

$btnOpen = New-Object System.Windows.Forms.Button
$btnOpen.Text = "Open Folder"
$btnOpen.Location = New-Object System.Drawing.Point(590, 362)
$btnOpen.Size = New-Object System.Drawing.Size(102, 32)
$btnOpen.Anchor = "Bottom,Right"
Style-DarkButton $btnOpen

$btnPush = New-Object System.Windows.Forms.Button
$btnPush.Text = "Push to GitHub"
$btnPush.Location = New-Object System.Drawing.Point(702, 362)
$btnPush.Size = New-Object System.Drawing.Size(118, 32)
$btnPush.Anchor = "Bottom,Right"
Style-DarkButton $btnPush -Primary

# Integrated Studio Progress Panel
$pnlProgress = New-Object System.Windows.Forms.Panel
$pnlProgress.Location = New-Object System.Drawing.Point(14, 410)
$pnlProgress.Size = New-Object System.Drawing.Size(806, 185)
$pnlProgress.Anchor = "Bottom,Left,Right"
$pnlProgress.BackColor = $cSurface
$pnlProgress.BorderStyle = "FixedSingle"

$lblStep = New-Object System.Windows.Forms.Label
$lblStep.Text = "Studio idle. Select a build and hit Push to GitHub."
$lblStep.Location = New-Object System.Drawing.Point(12, 10)
$lblStep.Size = New-Object System.Drawing.Size(540, 20)
$lblStep.Anchor = "Top,Left,Right"
$lblStep.ForeColor = [System.Drawing.Color]::White
$lblStep.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)

$lblEta = New-Object System.Windows.Forms.Label
$lblEta.Text = ""
$lblEta.Location = New-Object System.Drawing.Point(560, 12)
$lblEta.Size = New-Object System.Drawing.Size(230, 18)
$lblEta.Anchor = "Top,Right"
$lblEta.TextAlign = "MiddleRight"
$lblEta.ForeColor = $cMuted

$barTrack = New-Object System.Windows.Forms.Panel
$barTrack.Location = New-Object System.Drawing.Point(12, 36)
$barTrack.Size = New-Object System.Drawing.Size(780, 14)
$barTrack.Anchor = "Top,Left,Right"
$barTrack.BackColor = [System.Drawing.Color]::FromArgb(40, 40, 50)

$barFill = New-Object System.Windows.Forms.Panel
$barFill.Location = New-Object System.Drawing.Point(0, 0)
$barFill.Size = New-Object System.Drawing.Size(0, 14)
$barFill.BackColor = $cAccent
$barTrack.Controls.Add($barFill)

$txtLog = New-Object System.Windows.Forms.TextBox
$txtLog.Multiline = $true
$txtLog.ReadOnly = $true
$txtLog.ScrollBars = "Vertical"
$txtLog.Location = New-Object System.Drawing.Point(12, 60)
$txtLog.Size = New-Object System.Drawing.Size(780, 112)
$txtLog.Anchor = "Top,Bottom,Left,Right"
$txtLog.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#111116")
$txtLog.ForeColor = $cMuted
$txtLog.BorderStyle = "FixedSingle"
$txtLog.Font = New-Object System.Drawing.Font("Consolas", 8.5)

$pnlProgress.Controls.AddRange(@($lblStep, $lblEta, $barTrack, $txtLog))

$form.Controls.AddRange(@(
    $lblWatch, $txtWatch, $btnBrowseWatch,
    $lblRepo, $txtRepo, $btnBrowseRepo,
    $btnTabArchives, $btnTabCommits,
    $list, $listCommits,
    $chkSkipLaunch, $lblStatus, $btnLogs, $btnRefresh, $btnOpen, $btnPush, $pnlProgress
))

function Switch-View {
    param([string]$View)
    $script:activeView = $View
    $showArchives = ($View -eq "archives")
    $list.Visible = $showArchives
    $listCommits.Visible = -not $showArchives
    Update-PushButtonState
    $chkSkipLaunch.Enabled = $showArchives
    if ($showArchives) {
        Style-DarkButton $btnTabArchives -Primary
        Style-DarkButton $btnTabCommits
    } else {
        Style-DarkButton $btnTabArchives
        Style-DarkButton $btnTabCommits -Primary
    }
}

function Refresh-CommitsList {
    $listCommits.BeginUpdate()
    $listCommits.Items.Clear()
    foreach ($c in $script:remoteCommits) {
        $sha = if ($c.sha) { $c.sha.Substring(0, [math]::Min(7, $c.sha.Length)) } else { "-" }
        $msg = if ($c.commit -and $c.commit.message) { ($c.commit.message -split "\r?\n")[0] } else { "" }
        $author = if ($c.author -and $c.author.login) { $c.author.login }
                  elseif ($c.commit -and $c.commit.author -and $c.commit.author.name) { $c.commit.author.name }
                  else { "-" }
        $dt = "-"
        if ($c.commit -and $c.commit.author -and $c.commit.author.date) {
            try { $dt = [DateTime]::Parse($c.commit.author.date).ToLocalTime().ToString("yyyy-MM-dd HH:mm") } catch {}
        }
        $item = New-Object System.Windows.Forms.ListViewItem($sha)
        $item.SubItems.Add($msg) | Out-Null
        $item.SubItems.Add($author) | Out-Null
        $item.SubItems.Add($dt) | Out-Null
        $listCommits.Items.Add($item) | Out-Null
    }
    $listCommits.EndUpdate()
}

function Refresh-List {
    param([switch]$Force, [switch]$CheckGitHub)
    if ($CheckGitHub -or -not $script:remoteChecked) {
        Update-RemoteData
        Refresh-CommitsList
        $Force = $true
    }
    $dir = $txtWatch.Text.Trim()
    if (-not (Test-Path -LiteralPath $dir)) {
        $list.Items.Clear()
        $lblStatus.Text = "Watch folder not found."
        return
    }
    $files = @(Get-ChildItem -LiteralPath $dir -Filter $pattern -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending)
    $snapshot = ($files | ForEach-Object { "$($_.FullName)|$($_.Length)|$($_.LastWriteTimeUtc.Ticks)" }) -join ";"
    if (-not $Force -and $snapshot -eq $script:lastSnapshot) { return }
    $script:lastSnapshot = $snapshot

    $selectedPath = if ($list.SelectedItems.Count -gt 0) { $list.SelectedItems[0].Tag } else { $null }
    $list.BeginUpdate()
    $list.Items.Clear()
    foreach ($f in $files) {
        $ver = Get-ArchiveVersion $f.Name
        $pushedLabel = if (-not $script:remoteOk) { "?" }
                       elseif ($ver -and $script:remoteTags.Contains($ver)) { [char]0x2713 + " Pushed" }
                       else { "Pending" }

        $item = New-Object System.Windows.Forms.ListViewItem($f.Name)
        $item.ForeColor = [System.Drawing.Color]::White
        $item.SubItems.Add($(if ($ver) { $ver } else { "-" })) | Out-Null
        $item.SubItems.Add($pushedLabel) | Out-Null
        $item.SubItems.Add("$([math]::Round($f.Length / 1KB, 1)) KB") | Out-Null
        $item.SubItems.Add($f.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss")) | Out-Null
        $item.Tag = $f.FullName
        if ($selectedPath -and $f.FullName -eq $selectedPath) { $item.Selected = $true }
        $list.Items.Add($item) | Out-Null
    }
    $list.EndUpdate()

    $ghState = if ($script:remoteOk) { "$($script:remoteTags.Count) releases, $($script:remoteCommits.Count) commits" } else { "GitHub check unavailable" }
    $lblStatus.Text = "$($files.Count) local archive(s) | $ghState"
    Update-PushButtonState
}

function Update-PushButtonState {
    if ($script:phase -ne "idle" -or $script:activeView -ne "archives") {
        $btnPush.Enabled = $false
        return
    }
    if ($list.SelectedItems.Count -gt 0) {
        $selVer = $list.SelectedItems[0].SubItems[1].Text
        if ($selVer -and $selVer -ne "-" -and $script:remoteTags.Contains($selVer)) {
            $btnPush.Enabled = $false
            $btnPush.Text = "Already Pushed"
            return
        }
    }
    $btnPush.Enabled = $true
    $btnPush.Text = "Push to GitHub"
}

function Reset-ToIdle {
    $script:phase = "idle"
    $script:pollErrors = 0
    Update-PushButtonState
    $btnRefresh.Enabled = $true
}

$list.Add_SelectedIndexChanged({ Update-PushButtonState })
$btnTabArchives.Add_Click({ Switch-View "archives" })
$btnTabCommits.Add_Click({ Switch-View "commits" })
$btnBrowseWatch.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.SelectedPath = $txtWatch.Text
    if ($dlg.ShowDialog() -eq "OK") { $txtWatch.Text = $dlg.SelectedPath; Refresh-List -Force }
})
$btnBrowseRepo.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.SelectedPath = $txtRepo.Text
    if ($dlg.ShowDialog() -eq "OK") { $txtRepo.Text = $dlg.SelectedPath }
})
$btnLogs.Add_Click({ Show-LogsDialog })
$btnRefresh.Add_Click({ Refresh-List -Force -CheckGitHub })
$btnOpen.Add_Click({
    if (Test-Path -LiteralPath $txtWatch.Text) { Start-Process explorer.exe $txtWatch.Text }
})

$btnPush.Add_Click({
    if ($script:phase -ne "idle" -or $script:activeView -ne "archives") { return }
    if ($list.SelectedItems.Count -eq 0) {
        [System.Windows.Forms.MessageBox]::Show("Select an archive first.", "FREQ Sync Hub") | Out-Null
        return
    }
    $zipPath = $list.SelectedItems[0].Tag
    $zipName = [System.IO.Path]::GetFileName($zipPath)
    $selVer = Get-ArchiveVersion $zipName
    if ($selVer -and $script:remoteTags.Contains($selVer)) {
        [System.Windows.Forms.MessageBox]::Show("$selVer is already pushed to GitHub.", "FREQ Sync Hub") | Out-Null
        Update-PushButtonState
        return
    }
    $repoDir = $txtRepo.Text.Trim()
    if (-not (Test-Path -LiteralPath (Join-Path $repoDir ".git"))) {
        [System.Windows.Forms.MessageBox]::Show("Git repo not found at '$repoDir'.", "FREQ Sync Hub") | Out-Null
        return
    }
    $confirm = [System.Windows.Forms.MessageBox]::Show(
        "Push '$zipName' to GitHub using:`n$repoDir`n`nContinue?",
        "Confirm GitHub Push", "YesNo", "Question"
    )
    if ($confirm -ne "Yes") { return }

    $txtLog.Clear()
    $btnPush.Enabled = $false
    $btnRefresh.Enabled = $false
    $barFill.BackColor = $cAccent
    $script:activeRepo = $repoDir
    $script:skipLaunchRun = $chkSkipLaunch.Checked
    $script:phase = "pushing"
    $script:phaseStart = Get-Date
    $script:activeRunId = $null

    Add-Log "Unpacking demo tape: $zipName"
    Set-Progress 5 "Unpacking the demo tape..." "Elapsed: 00:00"

    $script:activeJob = Start-Job -ArgumentList $zipPath, $repoDir, $repoSlug -ScriptBlock {
        param($ZipPath, $RepoDir, $RepoSlug)
        $ErrorActionPreference = "Continue"

        $tmp = Join-Path $env:TEMP ("freq-extract-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
        $lockBackup = $null
        try {
            Expand-Archive -LiteralPath $ZipPath -DestinationPath $tmp -Force
            $srcRoot = Join-Path $tmp "freq"
            if (-not (Test-Path -LiteralPath $srcRoot)) { $srcRoot = $tmp }

            $lockPath = Join-Path $RepoDir "src-tauri\Cargo.lock"
            if (Test-Path -LiteralPath $lockPath) {
                $lockBackup = Join-Path $tmp "Cargo.lock.bak"
                Copy-Item -LiteralPath $lockPath -Destination $lockBackup -Force
            }
            foreach ($folder in @("src-tauri", "ui", "installer")) {
                $src = Join-Path $srcRoot $folder
                $dst = Join-Path $RepoDir $folder
                if (Test-Path -LiteralPath $src) {
                    robocopy $src $dst /MIR /NFL /NDL /NJH /NJS /NC /NS | Out-Null
                    if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $folder ($LASTEXITCODE)" }
                }
            }
            foreach ($file in @("CHANGELOG.md", "README.md", "LICENSE", "LICENSE.txt", "SECURITY.md", "PRIVACY.md")) {
                $sf = Join-Path $srcRoot $file
                if (Test-Path -LiteralPath $sf) {
                    Copy-Item -LiteralPath $sf -Destination (Join-Path $RepoDir $file) -Force
                }
            }
            if ($lockBackup) { Copy-Item -LiteralPath $lockBackup -Destination $lockPath -Force }
        } finally {
            if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
        }

        $inPkg = $false; $version = $null
        foreach ($line in Get-Content -LiteralPath (Join-Path $RepoDir "src-tauri\Cargo.toml")) {
            if ($line -match '^\[package\]') { $inPkg = $true; continue }
            if ($inPkg -and $line -match '^\[') { break }
            if ($inPkg -and $line -match '^\s*version\s*=\s*"([^"]+)"') { $version = $Matches[1]; break }
        }
        if (-not $version) { throw "Could not parse [package] version from Cargo.toml" }
        $tag = "v$version"

        Push-Location $RepoDir
        try {
            $addTargets = @("src-tauri", "ui", ".github", "installer", "CHANGELOG.md", "README.md", "LICENSE", "LICENSE.txt", "SECURITY.md", "PRIVACY.md") |
                Where-Object { Test-Path -LiteralPath (Join-Path $RepoDir $_) }
            $addOut = git -c core.safecrlf=false add -- $addTargets 2>&1 | Out-String; if ($LASTEXITCODE -ne 0) { throw "git add failed (exit $LASTEXITCODE): $addOut" }
            $changes = @(git diff --cached --name-only)
            if ($changes.Count -gt 0) {
                $label = [System.IO.Path]::GetFileNameWithoutExtension($ZipPath)
                Write-Output "Uploading $($changes.Count) changed file(s) to the label ($tag)..."
                $cOut = git commit -m "Update: $label" 2>&1 | Out-String
                if ($LASTEXITCODE -ne 0) { throw "git commit failed (exit $LASTEXITCODE): $cOut" }
                $pOut = git push origin main 2>&1 | Out-String
                if ($LASTEXITCODE -ne 0) { throw "git push failed (exit $LASTEXITCODE): $pOut" }
            } else {
                Write-Output "No file diffs. Triggering manual studio session ($tag)..."
                $wOut = gh workflow run "build-windows.yml" --repo $RepoSlug --ref main 2>&1 | Out-String; if ($LASTEXITCODE -ne 0) { throw "gh workflow run failed (exit $LASTEXITCODE): $wOut" }
            }
        } finally { Pop-Location }

        $headSha = (git -C $RepoDir rev-parse HEAD 2>$null | Out-String).Trim()
        $prevRunId = $null
        $prevJson = gh run list --repo $RepoSlug --workflow="build-windows.yml" --branch main --limit 1 --json databaseId 2>$null
        if ($LASTEXITCODE -eq 0 -and $prevJson) {
            foreach ($p in ($prevJson | ConvertFrom-Json)) { $prevRunId = $p.databaseId; break }
        }
        $run = $null
        for ($try = 0; $try -lt 15; $try++) {
            Start-Sleep -Seconds 2
            $rj = gh run list --repo $RepoSlug --workflow="build-windows.yml" --branch main --limit 5 --json databaseId,status,url,headSha 2>$null
            if ($LASTEXITCODE -eq 0 -and $rj) {
                $runs = New-Object System.Collections.ArrayList
                foreach ($entry in ($rj | ConvertFrom-Json)) { [void]$runs.Add($entry) }
                foreach ($cand in $runs) {
                    if ($changes.Count -gt 0 -and $headSha) {
                        if ($cand.headSha -eq $headSha) { $run = $cand; break }
                    } elseif (-not $prevRunId -or $cand.databaseId -ne $prevRunId) {
                        $run = $cand; break
                    }
                }
                if ($run) { break }
            }
        }
        [PSCustomObject]@{ Tag = $tag; RunId = $run.databaseId; Url = $run.url }
    }
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1500
$timer.Add_Tick({
    if ($script:phase -eq "idle") {
        Refresh-List
        return
    }

    $elapsed = ((Get-Date) - $script:phaseStart).TotalSeconds

    if ($script:phase -eq "pushing") {
        $msgs = @(Receive-Job -Job $script:activeJob -Keep:$false -ErrorAction SilentlyContinue)
        foreach ($m in $msgs) {
            if ($m -is [string]) { Add-Log $m }
            elseif ($m.Tag) { $script:activeTag = $m.Tag; $script:activeRunId = $m.RunId }
        }
        if ($script:activeJob.State -eq "Completed") {
            Remove-Job -Job $script:activeJob -Force
            $script:activeJob = $null
            if (-not $script:activeRunId) {
                $barFill.BackColor = $cErr
                Set-Progress 100 "Could not locate GitHub Actions run." "Elapsed: $(Format-Span $elapsed)"
                Add-Log "ERROR: Could not find build-windows.yml run after push."
                Reset-ToIdle
                return
            }
            Add-Log "Studio session started: Run #$($script:activeRunId) ($($script:activeTag))"
            $script:phase = "polling"
            $script:phaseStart = Get-Date
            $script:pollTick = 3
            Set-Progress 15 "Plugging in speakers..." "Elapsed: 00:00 | Est. left: ~04:10"
        } elseif ($script:activeJob.State -eq "Failed") {
            $errText = $script:activeJob.ChildJobs[0].JobStateInfo.Reason.Message
            Remove-Job -Job $script:activeJob -Force
            $script:activeJob = $null
            $barFill.BackColor = $cErr
            Set-Progress 100 "Push failed before build started." "Elapsed: $(Format-Span $elapsed)"
            Add-Log "ERROR: $errText"
            Reset-ToIdle
        } else {
            Set-Progress 10 "Uploading to the label..." "Elapsed: $(Format-Span $elapsed)"
        }
        return
    }

    if ($script:phase -eq "polling") {
        $script:pollTick++
        $etaLeft = [math]::Max(10, $script:estTotalSec - $elapsed)
        if ($script:pollTick -lt 3) {
            $lblEta.Text = "Elapsed: $(Format-Span $elapsed) | Est. left: ~$(Format-Span $etaLeft)"
            return
        }
        $script:pollTick = 0

        try {
            $raw = gh run view $script:activeRunId --repo $repoSlug --json status,conclusion,jobs 2>$null
            if (-not $raw) { return }
            $info = $raw | ConvertFrom-Json
            $script:pollErrors = 0
            $job = $info.jobs | Select-Object -First 1
            $steps = if ($job -and $job.steps) { @($job.steps) } else { @() }
            $totalSteps = if ($steps.Count -gt 0) { $steps.Count } else { 8 }
            $doneSteps = @($steps | Where-Object { $_.status -eq "completed" }).Count
            $activeStep = $steps | Where-Object { $_.status -eq "in_progress" } | Select-Object -First 1

            $pct = [int][math]::Round(15 + (($doneSteps / [double]$totalSteps) * 75))
            if ($activeStep) {
                $fun = Get-FunStepLabel $activeStep.name
                Set-Progress $pct "$fun ($doneSteps/$totalSteps)" "Elapsed: $(Format-Span $elapsed) | Est. left: ~$(Format-Span $etaLeft)"
                if (-not $script:lastLoggedStep -or $script:lastLoggedStep -ne $fun) {
                    $script:lastLoggedStep = $fun
                    Add-Log "$fun..."
                }
            } else {
                Set-Progress $pct "Warming up the studio... ($doneSteps/$totalSteps)" "Elapsed: $(Format-Span $elapsed) | Est. left: ~$(Format-Span $etaLeft)"
            }

            if ($info.status -eq "completed") {
                if ($info.conclusion -ne "success") {
                    $barFill.BackColor = $cErr
                    Set-Progress 100 "Build ended with: $($info.conclusion)" "Elapsed: $(Format-Span $elapsed)"
                    Add-Log "ERROR: Run #$($script:activeRunId) ended with $($info.conclusion)."; $failedId = $script:activeRunId; Reset-ToIdle; try { Add-Log (Get-FailedRunLog $failedId) } catch { Add-Log "Could not fetch failure log: $($_.Exception.Message)" }
                    Reset-ToIdle
                    return
                }
                Add-Log "Album pressed and live on GitHub ($($script:activeTag))!"
                $script:lastLoggedStep = ""
$script:pollErrors     = 0
$script:maxPollErrors  = 3

                if ($script:skipLaunchRun) {
                    $barFill.BackColor = $cOk
                    Set-Progress 100 "All set! $($script:activeTag) pushed." "Total: $(Format-Span $elapsed)"
                    Refresh-List -Force -CheckGitHub
                    Reset-ToIdle
                    return
                }

                $script:phase = "downloading"
                Set-Progress 92 "Checking album seal (SHA-256)..." "Elapsed: $(Format-Span $elapsed)"
                $script:activeJob = Start-Job -ArgumentList $script:activeTag, $repoSlug -ScriptBlock {
                    param($Tag, $RepoSlug)
                    $ErrorActionPreference = "Continue"
                    $runDir = Join-Path $env:USERPROFILE "Downloads\freq-latest"
                    if (Test-Path -LiteralPath $runDir) { Remove-Item -LiteralPath $runDir -Recurse -Force }
                    New-Item -ItemType Directory -Path $runDir -Force | Out-Null

                    gh release download $Tag --repo $RepoSlug --pattern "freq.exe" --dir $runDir --clobber
                    $exePath = Join-Path $runDir "freq.exe"
                    if (-not (Test-Path -LiteralPath $exePath)) { throw "freq.exe missing after download." }

                    $sumPath = Join-Path $runDir "SHA256SUMS.txt"
                    gh release download $Tag --repo $RepoSlug --pattern "SHA256SUMS.txt" --dir $runDir --clobber 2>$null
                    if (Test-Path -LiteralPath $sumPath) {
                        $expected = (Get-Content -LiteralPath $sumPath | Where-Object { $_ -match '\bfreq\.exe$' } | Select-Object -First 1) -split '\s+' | Select-Object -First 1
                        $actual = (Get-FileHash -LiteralPath $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
                        if (-not $expected -or $actual -ne $expected.ToLowerInvariant()) {
                            throw "SHA-256 mismatch for freq.exe!"
                        }
                        Write-Output "Album seal verified (SHA-256 match)."
                    } else {
                        Write-Output "Note: SHA256SUMS.txt not found in release $Tag."
                    }

                    Get-Process freq -ErrorAction SilentlyContinue | Stop-Process -Force
                    Start-Sleep -Milliseconds 300
                    Start-Process $exePath
                    Write-Output "Dropping the needle: launched freq.exe ($Tag)!"
                }
            }
        } catch {
            $script:pollErrors++; if ($script:pollErrors -ge $script:maxPollErrors) { $barFill.BackColor = $cErr; Set-Progress 100 "Stopped after 3 GitHub connection errors." "Elapsed: $(Format-Span $elapsed)"; Add-Log "ERROR: Stopped after $($script:maxPollErrors) failed checks. Last error: $($_.Exception.Message)"; Reset-ToIdle } else { Add-Log "Retry $($script:pollErrors)/$($script:maxPollErrors): Waiting to reconnect to GitHub... ($($_.Exception.Message))" }
        }
        return
    }

    if ($script:phase -eq "downloading") {
        $msgs = @(Receive-Job -Job $script:activeJob -Keep:$false -ErrorAction SilentlyContinue)
        foreach ($m in $msgs) { Add-Log $m }
        if ($script:activeJob.State -eq "Completed") {
            Remove-Job -Job $script:activeJob -Force
            $script:activeJob = $null
            $barFill.BackColor = $cOk
            Set-Progress 100 "Done! $($script:activeTag) verified & launched." "Total: $(Format-Span $elapsed)"
            Refresh-List -Force -CheckGitHub
            Reset-ToIdle
        } elseif ($script:activeJob.State -eq "Failed") {
            $errText = $script:activeJob.ChildJobs[0].JobStateInfo.Reason.Message
            Remove-Job -Job $script:activeJob -Force
            $script:activeJob = $null
            $barFill.BackColor = $cErr
            Set-Progress 100 "Download/verify failed." "Elapsed: $(Format-Span $elapsed)"
            Add-Log "ERROR: $errText"
            Refresh-List -Force -CheckGitHub
            Reset-ToIdle
        }
    }
})
$timer.Start()

$form.Add_Shown({
    try {
        $dark = 1
        [void][DwmApi.Native]::DwmSetWindowAttribute($form.Handle, 20, [ref]$dark, 4)
    } catch {}
    Refresh-List -Force -CheckGitHub
})
[void]$form.ShowDialog()
$timer.Stop()
$timer.Dispose()
if ($script:activeJob) { Stop-Job $script:activeJob -ErrorAction SilentlyContinue; Remove-Job $script:activeJob -Force -ErrorAction SilentlyContinue }

