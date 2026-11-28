# Atualização automática do Mapa Interativo.
# Baixa a versão mais nova dos dados das fontes (Open GTA 6 Map e RDOMap). Se algo mudou,
# gera os arquivos do site de novo e publica no Vercel (via GitHub). Registra tudo em ferramentas\atualizacao.log.
#
# Uso manual, na pasta MapaInterativo:   powershell -ExecutionPolicy Bypass -File ferramentas\atualizar.ps1
# Opções: -Forcar (gera e publica mesmo sem novidades) · -SemPublicar (só baixa e gera)
param([switch]$Forcar, [switch]$SemPublicar)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$raiz = Split-Path -Parent $PSScriptRoot
$log = Join-Path $PSScriptRoot 'atualizacao.log'
function Write-Log($msg) {
  $linha = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg"
  Add-Content -Path $log -Value $linha -Encoding utf8
  Write-Host $linha   # Write-Host: não entra no valor de retorno das funções
}
$headers = @{ 'User-Agent' = 'mapa-interativo-atualizador' }

function Get-UltimoCommit($repo, $ramo) {
  $c = Invoke-RestMethod -Headers $headers -Uri "https://api.github.com/repos/$repo/commits/$ramo"
  return $c.sha
}

# Baixa os arquivos para uma pasta temporária e só copia se todos vierem certos (JSON válido).
function Update-Fonte($nome, $repo, $ramo, $pasta, $arquivos) {
  $dir = Join-Path $raiz "ferramentas\$pasta"
  $arqCommit = Join-Path $dir 'COMMIT.txt'
  $atual = if (Test-Path $arqCommit) { ((Get-Content $arqCommit -Raw).Trim() -split '\s+')[0] } else { '' }
  $novo = Get-UltimoCommit $repo $ramo
  if ($novo -eq $atual -and -not $Forcar) { Write-Log "$nome sem novidades ($($novo.Substring(0,7)))."; return $false }
  $tmp = Join-Path $env:TEMP "mapa-atualizar-$pasta"
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -Confirm:$false }
  New-Item -ItemType Directory -Force $tmp | Out-Null
  foreach ($a in $arquivos.GetEnumerator()) {
    $destino = Join-Path $tmp $a.Key
    Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri "https://raw.githubusercontent.com/$repo/$novo/$($a.Value)" -OutFile $destino
    Get-Content $destino -Raw -Encoding utf8 | ConvertFrom-Json | Out-Null   # falha aqui se o JSON vier quebrado
  }
  Copy-Item -Force (Join-Path $tmp '*') $dir
  Set-Content -Path $arqCommit -Value $novo -Encoding ascii
  Write-Log "$nome atualizado: $(if ($atual) { $atual.Substring(0,7) } else { '?' }) -> $($novo.Substring(0,7))."
  return $true
}

try {
  Set-Location $raiz
  Write-Log '--- início ---'
  $gta = Update-Fonte 'Open GTA 6 Map' 'fbritoferreira/gta6' 'HEAD' 'gta6-dados' @{
    'locations.json' = 'public/data/locations.json'; 'categories.json' = 'public/data/categories.json'
    'removed.json' = 'public/data/removed.json'; 'districts.json' = 'public/data/districts.json'
  }
  $rdo = Update-Fonte 'RDOMap' 'jeanropke/RDOMap' 'master' 'rdomap-dados' @{
    'singleplayer.json' = 'data/singleplayer.json'; 'discoverables.json' = 'data/discoverables.json'
    'shops.json' = 'data/shops.json'; 'fasttravels.json' = 'data/fasttravels.json'
    'pt_BR.json' = 'langs/pt_BR.json'; 'en.json' = 'langs/en.json'
  }
  if (-not ($gta -or $rdo)) { Write-Log 'Nada para publicar.'; return }

  # gera os dados do site (os geradores param com erro se algo não bater, e aí nada é publicado)
  if ($gta) { node ferramentas\gerar-gta6.js | ForEach-Object { Write-Log "  $_" }; if ($LASTEXITCODE) { throw 'gerar-gta6.js falhou' } }
  if ($rdo) {
    $commitRdo = ((Get-Content (Join-Path $raiz 'ferramentas\rdomap-dados\COMMIT.txt') -Raw).Trim() -split '\s+')[0]
    # lista de imagens disponíveis no RDOMap (para o gerador saber quais desenhos existem)
    $arvore = Invoke-RestMethod -Headers $headers -Uri "https://api.github.com/repos/jeanropke/RDOMap/git/trees/$($commitRdo)?recursive=1"
    $imgs = @($arvore.tree | Where-Object { $_.type -eq 'blob' -and $_.path -like 'assets/images/icons/*' } | ForEach-Object { $_.path })
    if ($imgs.Count -gt 0) { $imgs | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $raiz 'ferramentas\rdomap-dados\imagens-disponiveis.json') }
    node ferramentas\gerar-rdr2.js | ForEach-Object { Write-Log "  $_" }
    if ($LASTEXITCODE) { throw 'gerar-rdr2.js falhou' }
    # baixa desenhos novos que o gerador passou a usar
    $usadas = Get-Content (Join-Path $raiz 'ferramentas\rdomap-dados\imagens-rdr2.json') -Raw | ConvertFrom-Json
    foreach ($p in $usadas) {
      $rel = $p.Substring('assets/images/icons/'.Length).Replace('/', '_')
      $arq = Join-Path $raiz "imagens\rdr2\$rel"
      if (-not (Test-Path $arq)) {
        Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri "https://raw.githubusercontent.com/jeanropke/RDOMap/$commitRdo/$p" -OutFile $arq
        Write-Log "  imagem nova: $rel"
      }
    }
  }

  # post automático no blog quando entram locais novos
  node ferramentas\gerar-novidades.js | ForEach-Object { Write-Log "  $_" }
  if ($LASTEXITCODE) { throw 'gerar-novidades.js falhou' }

  # descrições novas do GTA 6 ficam em inglês até serem traduzidas
  $sw = Join-Path $raiz 'sw.js'
  $versao = 'auto-' + (Get-Date -Format 'yyyyMMdd-HHmm')
  (Get-Content $sw -Raw -Encoding utf8) -replace "const VERSAO = '[^']*';", "const VERSAO = '$versao';" | Set-Content -NoNewline -Encoding utf8 $sw
  Write-Log "Versão do cache: $versao"

  if ($SemPublicar) { Write-Log 'Gerado sem publicar (-SemPublicar).'; return }
  $saida = powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'publicar.ps1') 2>&1 | Out-String
  if ($saida -match 'PUBLICADO') { Write-Log 'Enviado ao GitHub (o Vercel publica sozinho).' } else { throw "publicação falhou: $($saida.Substring([Math]::Max(0, $saida.Length - 400)))" }
}
catch {
  Write-Log "ERRO: $($_.Exception.Message)"
  exit 1
}
finally {
  Write-Log '--- fim ---'
}
