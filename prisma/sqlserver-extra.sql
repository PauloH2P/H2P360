-- H2P360 · SQL Server: o que o Prisma não exprime. Correr DEPOIS de `prisma migrate deploy`
-- e de prisma/sqlserver-indices.sql. Mantido à mão: rever sempre que entrar uma migração Postgres
-- com índices de expressão, vistas ou triggers.

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- ---------- Índices de expressão (no Postgres: lower(...)) ----------
-- No SQL Server a collation por omissão já não distingue maiúsculas, por isso basta o índice na coluna.
-- colaboradores lower(email): coberto pelo índice único filtrado colaboradores_email_key.
CREATE UNIQUE INDEX [empresas_nome] ON [dbo].[empresas] ([nome]);  -- Postgres: lower(btrim(nome)); a app faz trim
CREATE INDEX [fornecedores_nome] ON [dbo].[fornecedores] ([nome]);
CREATE UNIQUE INDEX [empresas_uma_propria] ON [dbo].[empresas] ([e_propria]) WHERE [e_propria] = 1;

-- Postgres: unique (data, colaborador_id, coalesce(obra_id, 0000…)). Em SQL Server: dois índices filtrados.
CREATE UNIQUE INDEX [registos_horas_unico_obra] ON [dbo].[registos_horas] ([data], [colaborador_id], [obra_id]) WHERE [obra_id] IS NOT NULL;
CREATE UNIQUE INDEX [registos_horas_unico_sem_obra] ON [dbo].[registos_horas] ([data], [colaborador_id]) WHERE [obra_id] IS NULL;
GO

-- ---------- Vista documentos_todos (0014) ----------
CREATE OR ALTER VIEW [dbo].[documentos_todos] AS
  SELECT d.id, d.tipo_codigo, CAST(N'obra' AS nvarchar(20)) AS entidade, d.obra_id AS entidade_id, d.descricao, d.link,
         d.nome_ficheiro, d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por FROM [dbo].[documentos_obra] d
  UNION ALL
  SELECT d.id, d.tipo_codigo, N'subempreiteiro', d.empresa_id, d.descricao, d.link,
         d.nome_ficheiro, d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por FROM [dbo].[documentos_subempreiteiro] d
  UNION ALL
  SELECT d.id, d.tipo_codigo, N'trabalhador', d.colaborador_id, d.descricao, d.link,
         d.nome_ficheiro, d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por FROM [dbo].[documentos_trabalhador] d;
GO

-- ---------- Regras que no Postgres são triggers (0014) ----------
-- "Sem empresa indicada fica na empresa própria" (trigger colaborador_empresa_omissao no Postgres):
-- no SQL Server fica na app (fase 2), que usa a empresa com e_propria = 1 ao criar um colaborador sem empresa.

-- Só entra na obra quem é da empresa própria ou de um subempreiteiro atribuído à obra.
CREATE OR ALTER TRIGGER [dbo].[obra_trabalhador_valido] ON [dbo].[obra_trabalhadores] AFTER INSERT, UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (
    SELECT 1 FROM inserted i
      JOIN [dbo].[colaboradores] c ON c.id = i.colaborador_id
      JOIN [dbo].[empresas] e ON e.id = c.empresa_id
     WHERE e.e_propria = 0
       AND NOT EXISTS (SELECT 1 FROM [dbo].[obra_empresas] oe WHERE oe.obra_id = i.obra_id AND oe.empresa_id = c.empresa_id))
    THROW 50003, N'O subempreiteiro deste trabalhador não está atribuído à obra.', 1;
END;
GO

-- Retirar um subempreiteiro da obra retira também os seus trabalhadores.
CREATE OR ALTER TRIGGER [dbo].[obra_empresa_retirada] ON [dbo].[obra_empresas] AFTER DELETE AS
BEGIN
  SET NOCOUNT ON;
  DELETE ot FROM [dbo].[obra_trabalhadores] ot
    JOIN [dbo].[colaboradores] c ON c.id = ot.colaborador_id
    JOIN deleted d ON d.obra_id = ot.obra_id AND d.empresa_id = c.empresa_id;
END;
GO

-- ---------- Ainda por portar (fase 2) ----------
-- * CHECK constraints das migrações (valores de estados, intervalos, formatos): no SQL Server a app valida com zod
--   (src/lib/validacao.ts); acrescentar CHECKs aqui só para as regras críticas.
-- * Funções movimentar_ferramenta, registar_evento_viatura, trocar_viatura: já estão na app desde o PR 2.
-- * encomenda_linhas.total: no Postgres é coluna calculada; no SQL Server calcula-a a app.
-- * Dados base (perfis, permissoes, menus, tipos_documento, fatores_horas): copiados na fase 5 (migração de dados).
