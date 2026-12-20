SET NOCOUNT ON;
SELECT 'tabelas: ' + CAST((SELECT COUNT(*) FROM sys.tables) AS varchar) + ', vistas: ' + CAST((SELECT COUNT(*) FROM sys.views) AS varchar)
     + ', triggers: ' + CAST((SELECT COUNT(*) FROM sys.triggers) AS varchar);
DECLARE @p uniqueidentifier=NEWID(), @s uniqueidentifier=NEWID(), @o uniqueidentifier=NEWID(), @c1 uniqueidentifier=NEWID(), @c2 uniqueidentifier=NEWID();
INSERT empresas(id,nome,e_propria) VALUES(@p,N'H2Plus',1),(@s,N'Sub Lda',0);
BEGIN TRY INSERT empresas(id,nome,e_propria) VALUES(NEWID(),N'Outra',1); THROW 50100,'FALHA: duas empresas próprias',1; END TRY BEGIN CATCH IF ERROR_NUMBER()=50100 THROW; PRINT 'ok: só uma empresa própria'; END CATCH
BEGIN TRY INSERT empresas(id,nome,e_propria) VALUES(NEWID(),N'h2plus',0); THROW 50100,'FALHA: nome repetido',1; END TRY BEGIN CATCH IF ERROR_NUMBER()=50100 THROW; PRINT 'ok: nome de empresa único (sem distinguir maiúsculas)'; END CATCH
INSERT perfis(codigo,nome) VALUES('COLABORADOR',N'Colaborador');
INSERT colaboradores(id,nome,empresa_id,perfil,perfil_codigo,updated_at) VALUES(@c1,N'A',@p,'colaborador','COLABORADOR',SYSUTCDATETIME()),(@c2,N'B',@s,'colaborador','COLABORADOR',SYSUTCDATETIME());
PRINT 'ok: vários colaboradores sem email';
INSERT obras(id,codigo,nome) VALUES(@o,'IE001',N'Obra teste');
INSERT obra_trabalhadores(obra_id,colaborador_id) VALUES(@o,@c1); PRINT 'ok: trabalhador da empresa própria entra na obra';
BEGIN TRY INSERT obra_trabalhadores(obra_id,colaborador_id) VALUES(@o,@c2); THROW 50100,'FALHA: subempreiteiro não atribuído entrou',1; END TRY BEGIN CATCH IF ERROR_NUMBER()=50100 THROW; PRINT 'ok: recusado: ' + ERROR_MESSAGE(); END CATCH
INSERT obra_empresas(obra_id,empresa_id) VALUES(@o,@s); INSERT obra_trabalhadores(obra_id,colaborador_id) VALUES(@o,@c2); PRINT 'ok: trabalhador de subempreiteiro atribuído entra';
DELETE obra_empresas WHERE obra_id=@o AND empresa_id=@s;
IF (SELECT COUNT(*) FROM obra_trabalhadores WHERE obra_id=@o) <> 1 THROW 50100,'FALHA: retirar subempreiteiro não retirou os seus trabalhadores',1;
PRINT 'ok: retirar o subempreiteiro retira os seus trabalhadores';
