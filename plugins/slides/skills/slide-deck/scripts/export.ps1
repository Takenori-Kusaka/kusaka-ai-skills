# Export a slide deck to PDF and to 2560x1440 PNGs (PowerPoint COM, Windows only).
#   powershell -ExecutionPolicy Bypass -File <scripts>/export.ps1 -Topic <topic> [-Root <dir>]
#   powershell -ExecutionPolicy Bypass -File <scripts>/export.ps1 -Pptx <path> -Pdf <path> -PngDir <dir>
# Writes .tmp/slides/<topic>/export/<topic>.pdf and export/png/sNNN.png (not committed).
# The PDF is what gets published. After exporting, record it: node <scripts>/meta.mjs <topic> --exported
# Keep this file ASCII-only: Windows PowerShell 5.1 reads scripts without a BOM as ANSI.
param([string]$Topic, [string]$Pptx, [string]$Pdf, [string]$PngDir, [string]$Root)
$ErrorActionPreference = 'Stop'
# -Root: the repository that holds slides/ and .tmp/. Default: SLIDES_ROOT, else the current directory.
$root = if ($Root) { (Resolve-Path $Root).Path } elseif ($env:SLIDES_ROOT) { (Resolve-Path $env:SLIDES_ROOT).Path } else { (Get-Location).Path }
if ($Topic) {
  if (-not $Pptx) { $Pptx = Join-Path $root ".tmp\slides\$Topic\$Topic.pptx" }
  if (-not $Pdf) { $Pdf = Join-Path $root ".tmp\slides\$Topic\export\$Topic.pdf" }
  if (-not $PngDir) { $PngDir = Join-Path $root ".tmp\slides\$Topic\export\png" }
}
if (-not $Pptx -or -not $Pdf -or -not $PngDir) { throw 'Give -Topic <topic>, or -Pptx, -Pdf and -PngDir.' }
if (-not (Test-Path $Pptx)) { throw "pptx not found: $Pptx (run: build.mjs <topic>)" }
$Pptx = (Resolve-Path $Pptx).Path
if ([System.IO.Path]::GetFileName($Pptx) -match '[^\x20-\x7E]' -or [System.IO.Path]::GetFileName($Pdf) -match '[^\x20-\x7E]') { throw 'File names must be ASCII (PowerPoint COM).' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Pdf) | Out-Null
New-Item -ItemType Directory -Force -Path $PngDir | Out-Null
$Pdf = Join-Path (Resolve-Path (Split-Path -Parent $Pdf)).Path (Split-Path -Leaf $Pdf)
# A PDF open in a viewer is locked on Windows; SaveAs would fail with a COM error that does not name the file.
if (Test-Path $Pdf) {
  try { $fs = [System.IO.File]::Open($Pdf, 'Open', 'ReadWrite', 'None'); $fs.Close() }
  catch { throw "Cannot write $Pdf : it is open in another program (a PDF viewer?). Close it and run again." }
}
$PngDir = (Resolve-Path $PngDir).Path
Get-ChildItem $PngDir -Filter s*.png | Remove-Item
$app = New-Object -ComObject PowerPoint.Application
try {
  $pres = $app.Presentations.Open($Pptx, $true, $false, $false)
  $pres.SaveAs($Pdf, 32)  # 32 = ppSaveAsPDF
  foreach ($sl in $pres.Slides) {
    $sl.Export((Join-Path $PngDir ("s{0:D3}.png" -f $sl.SlideIndex)), "PNG", 2560, 1440)
  }
  $count = $pres.Slides.Count
  $pres.Close()
} finally {
  $app.Quit()
}
"slides: $count"
"pdf: $Pdf"
"png: $PngDir"
