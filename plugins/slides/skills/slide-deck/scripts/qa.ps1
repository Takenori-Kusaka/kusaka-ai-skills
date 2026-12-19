# Layout QA for a slide deck (PowerPoint COM, Windows only).
#   powershell -ExecutionPolicy Bypass -File <scripts>/qa.ps1 -Topic <topic> [-Part pNN] [-Root <dir>]
#   powershell -ExecutionPolicy Bypass -File <scripts>/qa.ps1 -Pptx <path> -OutDir <dir>
# Writes one PNG per slide (1600x900) and overflow.txt into .tmp/slides/<topic>/qa/ (not committed).
# PNG names carry the Part: sNNN_<part>-KK.png (slide number, Part file, order within the Part), read from
# slidemap.txt that build.mjs writes. With -Part the names are <part>-KK.png. Without a slidemap: sNNN.png.
# overflow.txt lists: text taller than its box, tables that run into the evidence line, shapes that overlap
# a table, shapes outside the slide, and fonts that are not installed on this machine.
# COM needs absolute backslash paths and ASCII file names; this script resolves them.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads scripts without a BOM as ANSI.
param([string]$Topic, [string]$Part, [string]$Pptx, [string]$OutDir, [string]$Root)
$ErrorActionPreference = 'Stop'
# -Root: the repository that holds slides/ and .tmp/. Default: SLIDES_ROOT, else the current directory.
$root = if ($Root) { (Resolve-Path $Root).Path } elseif ($env:SLIDES_ROOT) { (Resolve-Path $env:SLIDES_ROOT).Path } else { (Get-Location).Path }
if (-not $Pptx) {
  if (-not $Topic) { throw 'Give -Topic <topic> or -Pptx <path>.' }
  $name = if ($Part) { $Part } else { $Topic }
  $Pptx = Join-Path $root ".tmp\slides\$Topic\$name.pptx"
  if (-not $OutDir) { $OutDir = Join-Path $root ".tmp\slides\$Topic\qa" }
}
if (-not $OutDir) { throw 'Give -OutDir <dir> together with -Pptx.' }
if (-not (Test-Path $Pptx)) { throw "pptx not found: $Pptx (run: build.mjs <topic>)" }
$Pptx = (Resolve-Path $Pptx).Path
if ([System.IO.Path]::GetFileName($Pptx) -match '[^\x20-\x7E]') { throw 'The pptx file name must be ASCII (PowerPoint COM).' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
Get-ChildItem $OutDir -Filter *.png | Remove-Item

# Slide number -> "sNNN_<part>-KK" from slidemap.txt (lines "S12<TAB>p03<TAB>kind<TAB>title").
$names = @{}
$map = Join-Path (Split-Path -Parent $Pptx) 'slidemap.txt'
if (-not $Part -and (Test-Path $map)) {
  $within = @{}
  foreach ($line in [System.IO.File]::ReadAllLines($map, [System.Text.Encoding]::UTF8)) {
    if ($line -match '^S(\d+)\t([^\t]+)\t') {
      $n = [int]$Matches[1]; $p = $Matches[2]
      $within[$p] = 1 + [int]$within[$p]
      $names[$n] = 's{0:D3}_{1}-{2:D2}' -f $n, $p, $within[$p]
    }
  }
}
function Get-PngName([int]$n) {
  if ($Part) { return '{0}-{1:D2}.png' -f $Part, $n }
  if ($names.ContainsKey($n)) { return $names[$n] + '.png' }
  return 's{0:D3}.png' -f $n
}

Add-Type -AssemblyName System.Drawing
$installed = @{}
foreach ($f in (New-Object System.Drawing.Text.InstalledFontCollection).Families) { $installed[$f.Name] = $true }
# The font collection reports localised family names on a Japanese system; English names resolve through FontFamily.
function Test-Font([string]$name) {
  if ($installed.ContainsKey($name)) { return $true }
  try { $ff = New-Object System.Drawing.FontFamily($name); $ff.Dispose(); return $true } catch { return $false }
}

$app = New-Object -ComObject PowerPoint.Application
$report = @()
$fonts = @{}
try {
  $pres = $app.Presentations.Open($Pptx, $true, $false, $false)
  $slideW = $pres.PageSetup.SlideWidth
  $slideH = $pres.PageSetup.SlideHeight
  $refsTop = 474  # 6.58in: tables must end above the evidence line (6.62in)
  foreach ($sl in $pres.Slides) {
    foreach ($sh in $sl.Shapes) {
      if ($sh.Left -lt -1 -or $sh.Top -lt -1 -or ($sh.Left + $sh.Width) -gt ($slideW + 1) -or ($sh.Top + $sh.Height) -gt ($slideH + 1)) {
        $report += "S{0} outside slide: {1}" -f $sl.SlideIndex, $sh.Name
      }
      if ($sh.HasTextFrame -and $sh.TextFrame.HasText) {
        $t = $sh.TextFrame.TextRange.Text
        # Font names come back empty when a text range mixes fonts; skip those
        foreach ($fn in @($sh.TextFrame.TextRange.Font.Name, $sh.TextFrame.TextRange.Font.NameFarEast)) {
          if ($fn) { $fonts[$fn] = $true }
        }
        $bh = $sh.TextFrame.TextRange.BoundHeight
        if ($bh -gt $sh.Height + 2 -and $t -notmatch '^\d+$') {
          if ($t.Length -gt 30) { $t = $t.Substring(0, 30) }
          $report += "S{0} over {1:N0}pt (box {2:N0}): {3}" -f $sl.SlideIndex, ($bh - $sh.Height), $sh.Height, ($t -replace "`r|`n", " ")
        }
      }
      if ($sh.HasTable) {
        $bottom = $sh.Top + $sh.Height
        if ($bottom -gt $refsTop) { $report += "S{0} table bottom {1:N0}pt (limit {2}pt)" -f $sl.SlideIndex, $bottom, $refsTop }
        foreach ($o in $sl.Shapes) {
          if ($o.Name -eq $sh.Name -or $o.HasTable) { continue }
          $ox = ($o.Left -lt $sh.Left + $sh.Width - 2) -and ($o.Left + $o.Width -gt $sh.Left + 2)
          if ($ox -and $o.Top -gt $sh.Top + 2 -and $o.Top -lt $bottom - 2) {
            $report += "S{0} overlaps table (shape top {1:N0}pt < table bottom {2:N0}pt)" -f $sl.SlideIndex, $o.Top, $bottom
            break
          }
        }
      }
    }
    $sl.Export((Join-Path $OutDir (Get-PngName $sl.SlideIndex)), "PNG", 1600, 900)
  }
  $count = $pres.Slides.Count
  $pres.Close()
} finally {
  $app.Quit()
}
if ($names.Count -and $names.Count -ne $count) { $report += "slidemap.txt lists $($names.Count) slides, the pptx has $count (PNG names may be wrong: run build.mjs again)" }
foreach ($f in ($fonts.Keys | Where-Object { $_ -and $_ -notmatch '^\+' } | Sort-Object)) {
  if (-not (Test-Font $f)) { $report += "FONT not installed: $f (PowerPoint substitutes another face; install it or change deck.json fonts)" }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines((Join-Path $OutDir 'overflow.txt'), [string[]]$report, $utf8)
"slides: $count, png: " + (Get-ChildItem $OutDir -Filter *.png).Count + ", findings: " + $report.Count
$report
