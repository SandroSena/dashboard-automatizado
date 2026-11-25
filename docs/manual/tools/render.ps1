# Gera o PDF de um HTML de ..\src com o Edge headless, ou o PNG de uma folha (pré-visualização).
# Uso:  powershell -NoProfile -ExecutionPolicy Bypass -File render.ps1 -Name amostra
#       powershell ... -File render.ps1 -Name amostra -Page p4 -Png C:\temp\p4.png
# O PNG usa a pré-visualização de tela do manual.css (folha A4 com as mesmas margens do @page;
# o título da página vira "OK" ou "TRANSBORDA …"). A paginação final vale no PDF.
# Obs.: lançar o Edge pelo Git Bash falha de forma intermitente; Start-Process -Wait é confiável.
param([string]$Name = 'amostra', [string]$Page = '', [string]$Png = '')
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$root = Split-Path -Parent $PSScriptRoot
$html = (Join-Path (Join-Path $root 'src') "$Name.html").Replace([string][char]92, '/')
$prof = Join-Path $env:TEMP ('edge-manual-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$common = @('--headless', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=10000', "--user-data-dir=`"$prof`"")
if ($Png) {
  $target = $Png
  # 794x1123 = A4 a 96 dpi; fator 2 para conferir texto pequeno.
  $a = $common + @('--hide-scrollbars', '--window-size=794,1123', '--force-device-scale-factor=2', "--screenshot=`"$Png`"", "file:///$html#$Page")
} else {
  $target = Join-Path $root "$Name.pdf"
  $a = $common + @('--no-pdf-header-footer', '--generate-pdf-document-outline', "--print-to-pdf=`"$target`"", "file:///$html")
}
if (Test-Path $target) { Remove-Item $target -Force }
Start-Process -FilePath $edge -ArgumentList $a -Wait -WindowStyle Hidden
Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
if (Test-Path $target) { "$target $((Get-Item $target).Length) bytes" } else { "FALHOU: $target" }
