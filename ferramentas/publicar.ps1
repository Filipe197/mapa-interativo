# Publica o site no Vercel: envia as mudanças para o GitHub, e o Vercel publica sozinho a cada envio.
# Uso, na pasta MapaInterativo:   powershell -ExecutionPolicy Bypass -File ferramentas\publicar.ps1
# A versão (sw.js e versao.json) muda sozinha no commit, pelo gancho ferramentas/pre-commit: quem está com o site aberto recebe a versão nova.
# O que não vai para o site publicado está em .vercelignore; o que não vai nem para o GitHub, em .gitignore.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

git add -A
if ($LASTEXITCODE) { throw 'git add falhou' }
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Output 'Nada mudou desde a última publicação.'; Write-Output 'PUBLICADO'; exit 0 }

git commit -q -m "Atualização $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
if ($LASTEXITCODE) { throw 'git commit falhou' }
git push -q origin HEAD
if ($LASTEXITCODE) { throw 'git push falhou (confira a internet e o login no GitHub)' }
Write-Output 'Enviado ao GitHub; o Vercel publica em 1 ou 2 minutos.'
Write-Output 'PUBLICADO'
