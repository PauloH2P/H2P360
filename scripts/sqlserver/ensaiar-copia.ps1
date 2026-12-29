<#
  H2P360 - Ensaio da copia dos dados do Supabase para a H2P360_DEV (correr no PC de desenvolvimento, na rede da empresa).
  1. Le a ligacao ao SQL Server de .env.local (DATABASE_URL_SQLSERVER)
  2. Recria as tabelas da H2P360_DEV. Recusa se alguma tiver dados.
  3. Pede a ligacao ao Supabase numa janela (colar no campo da password) e copia os dados. O Supabase so e lido.
  Nenhuma password e mostrada nem gravada.

  Uso:  powershell -ExecutionPolicy Bypass -File scripts\sqlserver\ensaiar-copia.ps1 [-SoCopiar]
#>
param([switch]$SoCopiar)
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))
$ddl = Join-Path $env:TEMP "h2p360_ddl.sql"
try {
    $m = Select-String -Path .env.local -Pattern '^DATABASE_URL_SQLSERVER="?([^"]+)"?\s*$' | Select-Object -First 1
    if (-not $m) { throw "Falta DATABASE_URL_SQLSERVER em .env.local." }
    $destino = $m.Matches[0].Groups[1].Value
    if ($destino -notmatch '^sqlserver://([^;:]+)(?::(\d+))?;') { throw "DATABASE_URL_SQLSERVER invalido." }
    $servidor = $Matches[1]; if ($Matches[2]) { $servidor += "," + $Matches[2] }
    if ($destino -notmatch ';database=H2P360_DEV(;|$)') { throw "So corre na H2P360_DEV." }
    if ($destino -notmatch ';password=\{(.+?)\}(;|$)') { throw "Password em falta em .env.local." }
    $env:SQLCMDPASSWORD = $Matches[1]
    $sq = @("-S", $servidor, "-C", "-b", "-I", "-U", "h2p360_app", "-d", "H2P360_DEV")

    if (-not $SoCopiar) {
        Write-Host "== Recriar as tabelas =="
        # O cmd grava a saida tal como vem (o ">" do PowerShell mudaria a codificacao)
        cmd /c "npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > `"$ddl`" 2>nul"
        if ($LASTEXITCODE -ne 0 -or (Get-Item $ddl).Length -lt 10000) { throw "Nao consegui gerar o esquema." }
        foreach ($f in "scripts\sqlserver\limpar-bd-dev.sql", $ddl, "prisma\sqlserver-indices.sql", "prisma\sqlserver-extra.sql") {
            & sqlcmd @sq -f 65001 -i $f
            if ($LASTEXITCODE -ne 0) { throw "Falhou em $f" }
            Write-Host "ok: $f"
        }
    }
    & sqlcmd @sq -h -1 -W -Q "SET NOCOUNT ON; SELECT CONCAT((SELECT COUNT(*) FROM sys.tables), ' tabelas, ', (SELECT COUNT(*) FROM sys.views), ' vistas, ', (SELECT COUNT(*) FROM sys.triggers), ' triggers (esperado: 64, 5, 2)')"
    if ($LASTEXITCODE -ne 0) { throw "Nao consegui contar as tabelas." }

    Write-Host "== Copiar os dados =="
    $cred = Get-Credential -UserName "supabase" -Message "H2P360: cole no campo da password a ligacao ao Supabase (postgres://...)"
    if (-not $cred) { throw "Janela cancelada." }
    $origem = $cred.GetNetworkCredential().Password.Trim().Trim('"')
    if ($origem -notmatch '^postgres(ql)?://[^:]+:[^@]+@[^/]+/') { throw "O texto colado nao e uma ligacao postgres:// completa." }
    $env:ORIGEM = $origem; $env:DESTINO = $destino
    node scripts/sqlserver/copiar-dados.mjs
    if ($LASTEXITCODE -ne 0) { throw "A copia falhou; a H2P360_DEV ficou com as tabelas vazias." }
} finally {
    Remove-Item Env:SQLCMDPASSWORD, Env:ORIGEM, Env:DESTINO -ErrorAction SilentlyContinue
    Remove-Item $ddl -ErrorAction SilentlyContinue
}
