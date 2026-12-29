-- Apaga as tabelas, vistas e triggers do H2P360 na BD de desenvolvimento, para as voltar a criar.
-- Só corre na H2P360_DEV e só se todas as tabelas estiverem vazias. Tudo ou nada (uma transação).
SET NOCOUNT ON; SET XACT_ABORT ON;
IF DB_NAME() <> N'H2P360_DEV' THROW 50200, N'Só pode correr na H2P360_DEV.', 1;
IF EXISTS (SELECT 1 FROM sys.partitions p JOIN sys.tables t ON t.object_id = p.object_id WHERE p.index_id IN (0, 1) AND p.rows > 0)
  THROW 50201, N'Há tabelas com dados: não apago nada.', 1;
DECLARE @sql nvarchar(max) = N'';
SELECT @sql += N'DROP VIEW ' + QUOTENAME(SCHEMA_NAME(schema_id)) + N'.' + QUOTENAME(name) + N';' FROM sys.views WHERE is_ms_shipped = 0;
SELECT @sql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(parent_object_id))
             + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';' FROM sys.foreign_keys;
SELECT @sql += N'DROP TABLE ' + QUOTENAME(SCHEMA_NAME(schema_id)) + N'.' + QUOTENAME(name) + N';' FROM sys.tables WHERE is_ms_shipped = 0;
BEGIN TRAN; EXEC sp_executesql @sql; COMMIT;
PRINT 'ok: BD de desenvolvimento limpa';
