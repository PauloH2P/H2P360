# Dados de teste

`seed.sql` cria 10 registos de teste em cada tabela de trabalho (empresas, trabalhadores de subempreiteiros,
obras, subempreiteiros e trabalhadores nas obras, moradas de descarga, documentos de obra/subempreiteiro/trabalhador,
registos de horas, documentos de compras com linhas e ligações, famílias dos fornecedores).

Tudo fica marcado: nomes começados por `[TESTE]`, obras `TS001`–`TS010` e `SEED_TESTE` nas notas.
`limpar.sql` apaga só esses registos. Não toca em configuração nem nos dados reais importados.

Correr no SQL Editor do Supabase (ou `psql -f`), primeiro `seed.sql`; para retirar, `limpar.sql`.
