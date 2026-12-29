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
-- Orçamentos: só uma versão adjudicada por orçamento; vários orçamentos sem obra
DECLARE @orc uniqueidentifier=NEWID(), @orc2 uniqueidentifier=NEWID(), @m uniqueidentifier=NEWID(), @venda decimal(14,2), @seco decimal(14,2), @obj decimal(14,2);
INSERT orcamentos(id,numero,nome,cliente_id) VALUES(@orc,N'T1',N'Teste',@p),(@orc2,N'T2',N'Teste 2',@p);
PRINT 'ok: vários orçamentos sem obra';
INSERT orcamento_versoes(id,orcamento_id,versao,adjudicada) VALUES(NEWID(),@orc,1,0),(NEWID(),@orc,2,0),(NEWID(),@orc,3,1);
BEGIN TRY INSERT orcamento_versoes(id,orcamento_id,versao,adjudicada) VALUES(NEWID(),@orc,4,1); THROW 50100,'FALHA: duas versões adjudicadas',1; END TRY BEGIN CATCH IF ERROR_NUMBER()=50100 THROW; PRINT 'ok: só uma versão adjudicada por orçamento'; END CATCH
-- Vista mapas_totais: 3 x 10,1235 = 30,37 (seco), objetivo com 10% = 27,33; 3 x 12 = 36 (venda)
INSERT familias(codigo,nome) VALUES(N'TST',N'Teste');
INSERT mapas(id,obra_id,familia_codigo) VALUES(@m,@o,N'TST');
INSERT mapa_linhas(id,mapa_id,descricao,quantidade,venda_unit,seco_unit) VALUES(NEWID(),@m,N'Cabo',3,12,10.1235);
SELECT @venda=venda, @seco=seco, @obj=objetivo FROM mapas_totais WHERE mapa_id=@m;
IF @venda<>36 OR @seco<>30.37 OR @obj<>27.33 THROW 50100,'FALHA: mapas_totais',1;
PRINT 'ok: totais do mapa comparativo';
IF (SELECT COUNT(*) FROM documentos_totais)+(SELECT COUNT(*) FROM documentos_linhas_estado)+(SELECT COUNT(*) FROM propostas_totais)+(SELECT COUNT(*) FROM documentos_todos)<>0 THROW 50100,'FALHA: vistas',1;
PRINT 'ok: as outras vistas respondem';
