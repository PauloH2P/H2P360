<#
  H2P360 - Fase 0 (correr no PC de desenvolvimento, na rede da empresa)
  1. Instala Node.js LTS e o sqlcmd (winget), se faltarem
  2. Cria a BD H2P360_DEV e o login h2p360_app no SQL Server (Windows auth)
  3. Escreve o DATABASE_URL em .env.local (a password nunca é mostrada)

  Uso:  powershell -ExecutionPolicy Bypass -File scripts\sqlserver\fase0.ps1 -Servidor "SERVIDOR\INSTANCIA"
  Se o seu utilizador Windows não for admin no SQL Server: acrescente -UtilizadorSql sa
#>
param(
    [Parameter(Mandatory = $true)][string]$Servidor,
    [string]$BD = "H2P360_DEV",
    [string]$UtilizadorSql = ""
)
$ErrorActionPreference = "Stop"
$raiz = Resolve-Path (Join-Path $PSScriptRoot "..\..")

function Tem($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function AtualizarPath {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                [Environment]::GetEnvironmentVariable("Path", "User")
}

Write-Host "== 1. Ferramentas ==" -ForegroundColor Cyan
if (-not (Tem node)) {
    winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
    AtualizarPath
}
Write-Host ("Node " + (node --version))
if (-not (Tem sqlcmd)) {
    winget install --id Microsoft.Sqlcmd -e --accept-source-agreements --accept-package-agreements
    AtualizarPath
}
Write-Host "sqlcmd OK"

Write-Host "== 2. Base de dados $BD em $Servidor ==" -ForegroundColor Cyan
# Password forte só com caracteres seguros para T-SQL e para o connection string
$chars = [char[]]"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!."
$bytes = New-Object byte[] 28
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$senha = "Aa1!" + (-join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] }))

$sqlArgs = @("-S", $Servidor, "-C", "-b", "-i", (Join-Path $PSScriptRoot "00-criar-bd-dev.sql"),
             "-v", "BD=$BD", "SENHA=$senha")
if ($UtilizadorSql) {
    $cred = Get-Credential -UserName $UtilizadorSql -Message "Password do $UtilizadorSql no SQL Server"
    $env:SQLCMDPASSWORD = $cred.GetNetworkCredential().Password
    $sqlArgs = @("-U", $UtilizadorSql) + $sqlArgs
} else { $sqlArgs = @("-E") + $sqlArgs }
& sqlcmd @sqlArgs
if ($LASTEXITCODE -ne 0) { throw "sqlcmd falhou (código $LASTEXITCODE)." }
Remove-Item Env:SQLCMDPASSWORD -ErrorAction SilentlyContinue

Write-Host "== 3. Teste com o login da app ==" -ForegroundColor Cyan
$env:SQLCMDPASSWORD = $senha
& sqlcmd -S $Servidor -C -b -U h2p360_app -d $BD -Q "SET NOCOUNT ON; SELECT SUSER_NAME() AS login, DB_NAME() AS bd"
if ($LASTEXITCODE -ne 0) { throw "O login h2p360_app não consegue entrar. Confirme se o SQL Server aceita autenticação mista (SQL Server and Windows)." }
Remove-Item Env:SQLCMDPASSWORD

Write-Host "== 4. .env.local ==" -ForegroundColor Cyan
$partes = $Servidor.Split("\")
$alvo = if ($partes.Length -gt 1) { "$($partes[0]);instanceName=$($partes[1])" } else { $Servidor }
$url = "sqlserver://$alvo;database=$BD;user=h2p360_app;password={$senha};encrypt=true;trustServerCertificate=true"
$envFile = Join-Path $raiz ".env.local"
$linhas = @()
if (Test-Path $envFile) { $linhas = Get-Content $envFile | Where-Object { $_ -notmatch '^DATABASE_URL_SQLSERVER=' } }
$linhas += "DATABASE_URL_SQLSERVER=`"$url`""
Set-Content -Path $envFile -Value $linhas -Encoding UTF8
Write-Host "DATABASE_URL_SQLSERVER gravado em $envFile (não vai para o GitHub)."
Write-Host "Fase 0 concluída." -ForegroundColor Green
