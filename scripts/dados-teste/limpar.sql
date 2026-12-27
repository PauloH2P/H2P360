-- Apaga todos os dados de teste criados por seed.sql (e só esses).
-- Ordem pensada para as chaves estrangeiras. Corre numa transação.

begin;

-- documentos de compras das obras de teste (linhas e ligações vão em cascata)
delete from documentos where obra_id in (select id from obras where codigo like 'TS0%' and notas = 'SEED_TESTE');

delete from registos_horas where obs like 'SEED_TESTE%';
delete from documentos_obra where notas = 'SEED_TESTE';
delete from documentos_subempreiteiro where notas = 'SEED_TESTE';
delete from documentos_trabalhador where notas = 'SEED_TESTE';
delete from moradas_carga_descarga where observacoes = 'SEED_TESTE';
delete from obra_trabalhadores where obra_id in (select id from obras where codigo like 'TS0%' and notas = 'SEED_TESTE');
delete from obra_empresas where obra_id in (select id from obras where codigo like 'TS0%' and notas = 'SEED_TESTE');
delete from obras where codigo like 'TS0%' and notas = 'SEED_TESTE';
delete from colaboradores where nome like '[TESTE]%' and notas = 'SEED_TESTE';
delete from empresas where nome like '[TESTE]%' and notas = 'SEED_TESTE';

do $$ begin
  if to_regclass('public._seed_fornecedor_familias') is not null then
    delete from fornecedor_familias ff using _seed_fornecedor_familias s
     where ff.fornecedor_id = s.fornecedor_id and ff.familia_codigo = s.familia_codigo;
    drop table _seed_fornecedor_familias;
  end if;
end $$;

commit;
