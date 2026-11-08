# Publica no repositório público de releases um release que o workflow já criou no repositório privado.
#
#   pwsh scripts/publish-public.ps1 v0.1.0            cria Brunovncs/doable-releases se faltar e publica a versão
#   pwsh scripts/publish-public.ps1 v0.1.0 -DryRun    só baixa os arquivos e mostra o latest.json corrigido
#
# O código-fonte fica privado; o repositório público só tem um README e os instaladores. É de lá que o app baixa as
# atualizações. Quando o segredo RELEASES_TOKEN e a variável RELEASES_REPO estiverem configurados, o workflow publica
# direto lá e este script deixa de ser necessário.
param(
    [Parameter(Mandatory)][string]$Tag,
    [string]$Source = "Brunovncs/doable",
    [string]$Target = "Brunovncs/doable-releases",
    [switch]$DryRun
)
$ErrorActionPreference = "Stop"

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }

Step "Arquivos do release $Tag em $Source"
$dir = Join-Path ([IO.Path]::GetTempPath()) "doable-release-$Tag"
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
gh release download $Tag --repo $Source --dir $dir
if ($LASTEXITCODE -ne 0) { throw "Não achei o release $Tag em $Source. O workflow Release terminou?" }
$assets = Get-ChildItem $dir -File
$assets | ForEach-Object { "  {0} ({1:N1} MB)" -f $_.Name, ($_.Length / 1MB) }
$latestPath = Join-Path $dir "latest.json"
if (-not (Test-Path $latestPath)) { throw "O release não tem latest.json." }

Step "latest.json apontando para $Target"
$latest = Get-Content $latestPath -Raw | ConvertFrom-Json
foreach ($platform in $latest.platforms.PSObject.Properties) {
    # Num repositório privado a URL é da API (.../releases/assets/<id>), sem o nome do arquivo. O arquivo certo é o
    # que tem um .sig com exatamente a assinatura anunciada.
    $sig = $assets | Where-Object { $_.Extension -eq ".sig" -and (Get-Content $_.FullName -Raw).Trim() -eq $platform.Value.signature.Trim() } | Select-Object -First 1
    if (-not $sig) { throw "Nenhum .sig do release bate com a assinatura de $($platform.Name)." }
    $file = $sig.Name.Substring(0, $sig.Name.Length - 4)
    if (-not (Test-Path (Join-Path $dir $file))) { throw "O latest.json cita $file, que não está no release." }
    $platform.Value.url = "https://github.com/$Target/releases/download/$Tag/$file"
}
$latest | ConvertTo-Json -Depth 10 | Set-Content $latestPath -Encoding utf8NoBOM
Get-Content $latestPath | Select-String -NotMatch '"signature"'

if ($DryRun) {
    Write-Host "`nEnsaio: nada foi publicado. Arquivos em $dir"
    exit 0
}

Step "Repositório público $Target"
gh repo view $Target --json url --jq .url 2>$null
if ($LASTEXITCODE -ne 0) {
    gh repo create $Target --public --description "Instaladores e atualizações do Doable. O código-fonte é privado." --disable-wiki --disable-issues --add-readme
    if ($LASTEXITCODE -ne 0) { throw "Não consegui criar $Target." }
    $readme = @"
# Doable

*Make anything doable.* Instaladores e atualizações do Doable para Windows.

Baixe o instalador mais recente em [Releases](https://github.com/$Target/releases/latest). Depois de instalado, o Doable se atualiza sozinho: as atualizações vêm daqui e são assinadas, e o app só instala o que a Doable publicou.

O código-fonte é privado por enquanto. Este repositório só tem os instaladores.

O instalador ainda não tem assinatura de código da Microsoft, então o Windows pode mostrar o aviso do SmartScreen na primeira vez. Clique em "Mais informações" e depois em "Executar assim mesmo".
"@
    $sha = gh api "repos/$Target/contents/README.md" --jq .sha
    $body = @{ message = "README"; content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($readme)); sha = $sha } | ConvertTo-Json
    $body | gh api -X PUT "repos/$Target/contents/README.md" --input - | Out-Null
}

Step "Release $Tag em $Target"
gh release view $Tag --repo $Target --json url 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw "$Target já tem o release $Tag. Apague-o antes se quiser publicar de novo." }
$notes = gh release view $Tag --repo $Source --json body --jq .body
$notesFile = Join-Path $dir "notes.md"
Set-Content $notesFile $notes -Encoding utf8NoBOM
gh release create $Tag --repo $Target --title "Doable $Tag" --notes-file $notesFile ($assets | ForEach-Object { $_.FullName })
if ($LASTEXITCODE -ne 0) { throw "Não consegui criar o release em $Target." }

Step "O endereço que o app consulta responde?"
$check = Invoke-RestMethod "https://github.com/$Target/releases/latest/download/latest.json"
"  versão anunciada: $($check.version)"
if ($check.version -ne $Tag.TrimStart("v")) { throw "O latest.json público anuncia $($check.version), não $Tag." }
Write-Host "`nPronto: quem tem o Doable instalado vai ver a $Tag na próxima busca por atualização." -ForegroundColor Green
