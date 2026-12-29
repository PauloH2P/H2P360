-- GERADO por scripts/sqlserver/gerar-schema-prisma.sh. Não editar à mão.
-- Índices únicos filtrados: no SQL Server um UNIQUE normal só aceita um NULL.
SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON;
CREATE UNIQUE INDEX [colaboradores_email_key] ON [dbo].[colaboradores] ([email]) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX [colaboradores_empresa_nif] ON [dbo].[colaboradores] ([empresa_id], [nif]) WHERE nif IS NOT NULL;
CREATE UNIQUE INDEX [conf_documentos_codigo_key] ON [dbo].[conf_documentos] ([codigo]) WHERE codigo IS NOT NULL;
CREATE UNIQUE INDEX [distribuicao_obras_data_colaborador_id_obra_id_key] ON [dbo].[distribuicao_obras] ([data], [colaborador_id], [obra_id]) WHERE colaborador_id IS NOT NULL;
CREATE UNIQUE INDEX [distribuicao_obras_data_empresa_id_obra_id_key] ON [dbo].[distribuicao_obras] ([data], [empresa_id], [obra_id]) WHERE empresa_id IS NOT NULL;
CREATE UNIQUE INDEX [empresas_nif] ON [dbo].[empresas] ([nif]) WHERE nif IS NOT NULL;
CREATE UNIQUE INDEX [faturas_venda_toconline_id_key] ON [dbo].[faturas_venda] ([toconline_id]) WHERE toconline_id IS NOT NULL;
CREATE UNIQUE INDEX [ferramentas_n_inventario_key] ON [dbo].[ferramentas] ([n_inventario]) WHERE n_inventario IS NOT NULL;
CREATE UNIQUE INDEX [fornecedores_codigo_erp_key] ON [dbo].[fornecedores] ([codigo_erp]) WHERE codigo_erp IS NOT NULL;
CREATE UNIQUE INDEX [fornecedores_nif_key] ON [dbo].[fornecedores] ([nif]) WHERE nif IS NOT NULL;
CREATE UNIQUE INDEX [menu_itens_pagina] ON [dbo].[menu_itens] ([pagina]) WHERE pagina IS NOT NULL;
CREATE UNIQUE INDEX [orcamento_versoes_adjudicada] ON [dbo].[orcamento_versoes] ([orcamento_id]) WHERE adjudicada = 1;
CREATE UNIQUE INDEX [orcamentos_obra_id_key] ON [dbo].[orcamentos] ([obra_id]) WHERE obra_id IS NOT NULL;
CREATE UNIQUE INDEX [propostas_fornecedor_mapa_id_fornecedor_id_key] ON [dbo].[propostas_fornecedor] ([mapa_id], [fornecedor_id]) WHERE mapa_id IS NOT NULL;
