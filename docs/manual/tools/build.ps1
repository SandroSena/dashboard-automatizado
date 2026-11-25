# Gera os três PDFs da entrega final em docs/manual/ (ou só os passados em -Docs).
# Duas passadas por documento: a primeira descobre as páginas de cada título (tools/paginas.py,
# precisa de Python com pypdf) e a segunda imprime o sumário com os números certos.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File docs\manual\tools\build.ps1
param([string[]]$Docs = @('guia-de-instalacao', 'manual-do-usuario', 'documentacao-tecnica'))
$Docs = $Docs | ForEach-Object { $_ -split ',' }
$render = Join-Path $PSScriptRoot 'render.ps1'
$paginas = Join-Path $PSScriptRoot 'paginas.py'
foreach ($d in $Docs) {
  & $render -Name $d | Out-Null
  python $paginas $d
  & $render -Name $d
}
