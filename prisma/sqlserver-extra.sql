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

-- ---------- Colunas calculadas ----------
ALTER TABLE [dbo].[documentos_linhas] DROP COLUMN [total_liquido];
GO
ALTER TABLE [dbo].[documentos_linhas] ADD [total_liquido]
  AS CAST(ROUND(([quantidade] * [preco_unitario]) * (1 - [desconto_pct] / 100), 2) AS decimal(14, 2)) PERSISTED;
GO

-- ---------- Vista documentos_todos (0030) ----------
-- O id das linhas vindas da ficha é o mesmo que no Postgres: md5(id do colaborador + tipo).
CREATE OR ALTER VIEW [dbo].[documentos_todos] AS
  SELECT d.id, d.tipo_codigo, CAST(N'obra' AS nvarchar(20)) AS entidade, d.obra_id AS entidade_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, CAST(N'documento' AS nvarchar(20)) AS origem, d.ativo FROM [dbo].[documentos_obra] d
  UNION ALL
  SELECT d.id, d.tipo_codigo, N'subempreiteiro', d.empresa_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, N'documento', d.ativo FROM [dbo].[documentos_subempreiteiro] d
  UNION ALL
  SELECT d.id, d.tipo_codigo, N'trabalhador', d.colaborador_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, N'documento', d.ativo FROM [dbo].[documentos_trabalhador] d
  UNION ALL
  SELECT CAST(STUFF(STUFF(STUFF(STUFF(h.md5, 21, 0, '-'), 17, 0, '-'), 13, 0, '-'), 9, 0, '-') AS uniqueidentifier),
         f.tipo, N'trabalhador', c.id, N'N.º ' + f.numero, NULL, NULL,
         NULL, f.validade, NULL, c.created_at, NULL, N'ficha',
         CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[documentos_trabalhador] d
                                 WHERE d.colaborador_id = c.id AND d.tipo_codigo = f.tipo AND d.ativo = 1
                                   AND (f.validade IS NULL OR d.data_validade IS NULL OR d.data_validade >= f.validade)) THEN 0 ELSE 1 END AS bit)
    FROM [dbo].[colaboradores] c
   CROSS APPLY (VALUES (N'cartao_cidadao', c.cc_numero, c.cc_validade),
                       (N'passaporte', c.passaporte_numero, c.passaporte_validade),
                       (N'titulo_residencia', c.tr_numero, c.tr_validade)) AS f(tipo, numero, validade)
   CROSS APPLY (SELECT CONVERT(varchar(32), HASHBYTES('MD5', LOWER(CONVERT(varchar(36), c.id)) + CAST(f.tipo AS varchar(60))), 2) AS md5) h
   WHERE f.numero IS NOT NULL AND c.ativo = 1;
GO

-- ---------- Vistas de totais ----------
CREATE OR ALTER VIEW [dbo].[documentos_totais] AS
  SELECT d.id AS documento_id,
         CAST(COALESCE(SUM(l.total_liquido), 0) AS decimal(14, 2)) AS total_liquido,
         CAST(COALESCE(SUM(ROUND(l.total_liquido * l.iva_pct / 100, 2)), 0) AS decimal(14, 2)) AS total_iva,
         COUNT(l.id) AS n_linhas
    FROM [dbo].[documentos] d
    LEFT JOIN [dbo].[documentos_linhas] l ON l.documento_id = d.id
   GROUP BY d.id;
GO
CREATE OR ALTER VIEW [dbo].[documentos_linhas_estado] AS
  SELECT l.id AS linha_id, l.documento_id,
         CAST(COALESCE((SELECT SUM(g.quantidade)
                          FROM [dbo].[documentos_linhas_ligacoes] g
                          JOIN [dbo].[documentos_linhas] ld ON ld.id = g.linha_destino_id
                          JOIN [dbo].[documentos] dd ON dd.id = ld.documento_id
                         WHERE g.linha_origem_id = l.id AND dd.estado <> 'anulado'), 0) AS decimal(14, 3)) AS qtd_satisfeita
    FROM [dbo].[documentos_linhas] l;
GO
CREATE OR ALTER VIEW [dbo].[mapas_totais] AS
  SELECT m.id AS mapa_id, COUNT(l.id) AS n_linhas,
         CAST(COALESCE(SUM(ROUND(l.quantidade * l.venda_unit, 2)), 0) AS decimal(14, 2)) AS venda,
         CAST(COALESCE(SUM(ROUND(l.quantidade * l.seco_unit, 2)), 0) AS decimal(14, 2)) AS seco,
         CAST(ROUND(COALESCE(SUM(ROUND(l.quantidade * l.seco_unit, 2)), 0) * (1 - m.objetivo_pct / 100), 2) AS decimal(14, 2)) AS objetivo
    FROM [dbo].[mapas] m
    LEFT JOIN [dbo].[mapa_linhas] l ON l.mapa_id = m.id
   GROUP BY m.id, m.objetivo_pct;
GO
CREATE OR ALTER VIEW [dbo].[propostas_totais] AS
  SELECT p.id AS proposta_id, COUNT(x.linha_id) AS n_precos,
         CAST(CASE WHEN COUNT(x.linha_id) > 0 THEN SUM(ROUND(l.quantidade * x.preco_unitario, 2)) ELSE p.valor END AS decimal(14, 2)) AS total
    FROM [dbo].[propostas_fornecedor] p
    LEFT JOIN [dbo].[proposta_precos] x ON x.proposta_id = p.id
    LEFT JOIN [dbo].[mapa_linhas] l ON l.id = x.linha_id
   GROUP BY p.id, p.valor;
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
-- * Dados base (perfis, permissoes, menus, tipos_documento, fatores_horas): copiados na fase 5 (migração de dados).
