/*
  H2P360 - Fase 0: base de dados de desenvolvimento no SQL Server
  Cria a BD H2P360_DEV e o login h2p360_app (só para a app).
  Não toca na BD do ERP. Pode correr-se várias vezes (é idempotente).

  Variáveis sqlcmd: $(BD) e $(SENHA)
  Ex.: sqlcmd -S SERVIDOR\INSTANCIA -E -i 00-criar-bd-dev.sql -v BD="H2P360_DEV" SENHA="..."
*/
SET NOCOUNT ON;

IF DB_ID(N'$(BD)') IS NULL
BEGIN
    CREATE DATABASE [$(BD)];
    PRINT 'BD $(BD) criada.';
END
ELSE PRINT 'BD $(BD) já existia.';
GO

ALTER DATABASE [$(BD)] SET RECOVERY SIMPLE;
ALTER DATABASE [$(BD)] SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
GO

IF SUSER_ID(N'h2p360_app') IS NULL
BEGIN
    CREATE LOGIN [h2p360_app] WITH PASSWORD = N'$(SENHA)',
        DEFAULT_DATABASE = [$(BD)], CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
    PRINT 'Login h2p360_app criado.';
END
ELSE
BEGIN
    ALTER LOGIN [h2p360_app] WITH PASSWORD = N'$(SENHA)';
    PRINT 'Login h2p360_app já existia: password atualizada.';
END
GO

USE [$(BD)];
GO
IF USER_ID(N'h2p360_app') IS NULL
    CREATE USER [h2p360_app] FOR LOGIN [h2p360_app];
-- Em DEV o Prisma precisa de criar tabelas (ddladmin). Em produção retira-se.
ALTER ROLE db_datareader ADD MEMBER [h2p360_app];
ALTER ROLE db_datawriter ADD MEMBER [h2p360_app];
ALTER ROLE db_ddladmin  ADD MEMBER [h2p360_app];
GRANT EXECUTE TO [h2p360_app];
GO

-- O login da app não tem acesso a nenhuma outra BD (ERP incluído).
SELECT 'OK' AS estado, DB_NAME() AS bd, SERVERPROPERTY('Edition') AS edicao,
       SERVERPROPERTY('ProductVersion') AS versao;
GO
