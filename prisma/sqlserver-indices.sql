-- GERADO por scripts/sqlserver/gerar-schema-prisma.sh. Não editar à mão.
-- Índices únicos filtrados: no SQL Server um UNIQUE normal só aceita um NULL.
SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON;
CREATE UNIQUE INDEX [colaboradores_email_key] ON [dbo].[colaboradores] ([email]) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX [empresas_nif] ON [dbo].[empresas] ([nif]) WHERE nif IS NOT NULL;
CREATE UNIQUE INDEX [ferramentas_n_inventario_key] ON [dbo].[ferramentas] ([n_inventario]) WHERE n_inventario IS NOT NULL;
CREATE UNIQUE INDEX [fornecedores_codigo_erp_key] ON [dbo].[fornecedores] ([codigo_erp]) WHERE codigo_erp IS NOT NULL;
CREATE UNIQUE INDEX [fornecedores_nif_key] ON [dbo].[fornecedores] ([nif]) WHERE nif IS NOT NULL;
CREATE UNIQUE INDEX [menu_itens_pagina] ON [dbo].[menu_itens] ([pagina]) WHERE pagina IS NOT NULL;
