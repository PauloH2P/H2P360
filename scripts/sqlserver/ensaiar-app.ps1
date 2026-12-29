<#
  H2P360 - Corre a aplicacao neste PC ligada a H2P360_DEV, para a experimentar. Nao mexe na versao em uso.
  1. Le a ligacao ao SQL Server de .env.local (DATABASE_URL_SQLSERVER)
  2. Desliga na H2P360_DEV o SharePoint e o TOConline (os dados copiados trazem as chaves reais)
  3. Compila e arranca em http://localhost:3360, so acessivel neste PC

  Uso:    powershell -ExecutionPolicy Bypass -File scripts\sqlserver\ensaiar-app.ps1 [-SemCompilar]
  Parar:  fechar a janela da aplicacao
#>
param([switch]$SemCompilar)
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))
$porta = 3360
try {
    $m = Select-String -Path .env.local -Pattern '^DATABASE_URL_SQLSERVER="?([^"]+)"?\s*$' | Select-Object -First 1
    if (-not $m) { throw "Falta DATABASE_URL_SQLSERVER em .env.local." }
    $url = $m.Matches[0].Groups[1].Value
    if ($url -notmatch '^sqlserver://([^;:]+)(?::(\d+))?;') { throw "DATABASE_URL_SQLSERVER invalido." }
    $servidor = $Matches[1]; if ($Matches[2]) { $servidor += "," + $Matches[2] }
    if ($url -notmatch ';database=H2P360_DEV(;|$)') { throw "So corre na H2P360_DEV." }
    if ($url -notmatch ';password=\{(.+?)\}(;|$)') { throw "Password em falta em .env.local." }
    if (Select-String -Path .env.local -Pattern '^(M365_CLIENT_SECRET|SMTP_HOST|ALERTA_EMAIL)="?[^"\s]' -Quiet) { throw "O .env.local tem SharePoint ou email configurados: retire-os antes do ensaio." }
    if (Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue) { throw "A porta $porta ja esta a ser usada: a aplicacao ja esta aberta?" }

    $env:SQLCMDPASSWORD = $Matches[1]
    & sqlcmd -S $servidor -C -b -I -U h2p360_app -d H2P360_DEV -h -1 -W -Q "SET NOCOUNT ON; IF DB_NAME() <> 'H2P360_DEV' THROW 50200, 'So na H2P360_DEV.', 1; UPDATE configuracoes SET valor = NULL WHERE chave IN ('m365_client_secret', 'toconline_client_secret'); SELECT CONCAT('ligacoes externas ainda com chave (tem de ser 0): ', COUNT(*)) FROM configuracoes WHERE chave IN ('m365_client_secret', 'toconline_client_secret') AND valor IS NOT NULL"
    if ($LASTEXITCODE -ne 0) { throw "Nao consegui desligar o SharePoint e o TOConline: nao arranco a aplicacao." }
    Remove-Item Env:SQLCMDPASSWORD

    $env:DATABASE_URL = $url
    $env:APP_URL = "http://localhost:$porta"
    if (-not $SemCompilar) {
        cmd /c "npm run build 2>&1"
        if ($LASTEXITCODE -ne 0) { throw "A compilacao falhou." }
    }
    # Janela propria, para continuar aberta depois deste script acabar
    Start-Process cmd -ArgumentList "/k", "title H2P360 ENSAIO - fechar para parar && node node_modules\next\dist\bin\next start -H 127.0.0.1 -p $porta > `"$env:TEMP\h2p360-ensaio.log`" 2>&1"
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 500
        try { $r = Invoke-RestMethod "http://127.0.0.1:$porta/api/saude" -TimeoutSec 10; if ($r.ok) { Write-Host "Pronta em http://localhost:$porta (registo em $env:TEMP\h2p360-ensaio.log)"; exit 0 } } catch { }
    }
    throw "A aplicacao nao respondeu. Ver $env:TEMP\h2p360-ensaio.log"
} finally {
    Remove-Item Env:SQLCMDPASSWORD, Env:DATABASE_URL -ErrorAction SilentlyContinue
}
