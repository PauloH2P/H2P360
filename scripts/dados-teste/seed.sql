-- Dados de teste do H2P360: 10 registos por tabela de trabalho.
-- Tudo o que este script cria fica marcado para se apagar com limpar.sql:
--   empresas e trabalhadores com nome "[TESTE] ...", obras com código TS001..TS010,
--   e "SEED_TESTE" nas notas/observações dos restantes registos.
-- Não mexe em configuração (perfis, permissões, menus, séries, tipos) nem em dados reais
-- já carregados (artigos, fornecedores, ferramentas, viaturas, colaboradores H2P).
-- Corre numa transação: ou entra tudo, ou nada.

begin;

do $$ begin
  if exists (select 1 from obras where codigo like 'TS0%') then
    raise exception 'Já existem dados de teste (obras TS0xx). Corre limpar.sql primeiro.';
  end if;
end $$;

-- 1. Empresas: 5 clientes/donos de obra e 5 subempreiteiros
insert into empresas (nome, nif, morada, codigo_postal, localidade, email, telefone, contacto,
                      e_cliente, e_dono_obra, e_subempreiteiro, alvara, custo_hora, notas) values
('[TESTE] Construções Atlântico SA', '509900003', 'Rua do Porto, 120', '4900-350', 'Viana do Castelo', 'geral@atlantico.teste', '258000101', 'Rui Costa', true, false, false, null, null, 'SEED_TESTE'),
('[TESTE] Imobiliária Ribeira Lda', '509900011', 'Av. da Liberdade, 45', '4710-251', 'Braga', 'obras@ribeira.teste', '253000102', 'Ana Sousa', true, true, false, null, null, 'SEED_TESTE'),
('[TESTE] Município de Ponte Verde', '509900020', 'Praça do Município', '4990-062', 'Ponte de Lima', 'obras@pverde.teste', '258000103', 'Eng. Carlos Lima', false, true, false, null, null, 'SEED_TESTE'),
('[TESTE] Hotel Douro Sul SA', '509900038', 'Cais da Ribeira, 9', '4050-509', 'Porto', 'manutencao@dourosul.teste', '222000104', 'Marta Reis', true, false, false, null, null, 'SEED_TESTE'),
('[TESTE] Têxtil Minho Lda', '509900046', 'Zona Industrial, Lote 12', '4760-124', 'Vila Nova de Famalicão', 'geral@textilminho.teste', '252000105', 'Jorge Faria', true, true, false, null, null, 'SEED_TESTE'),
('[TESTE] Eletro Norte Instalações Lda', '509900054', 'Rua da Indústria, 3', '4935-231', 'Viana do Castelo', 'geral@eletronorte.teste', '258000106', 'Pedro Mota', false, false, true, 'AL-12345-PUB', 18.50, 'SEED_TESTE'),
('[TESTE] Climatiza Mais Lda', '509900062', 'Rua Nova, 77', '4700-312', 'Braga', 'geral@climatiza.teste', '253000107', 'Sérgio Dias', false, false, true, 'AL-23456-PUB', 20.00, 'SEED_TESTE'),
('[TESTE] Serralharia Lima Lda', '509900070', 'Lugar do Souto', '4990-711', 'Ponte de Lima', 'geral@serlima.teste', '258000108', 'Manuel Lima', false, false, true, 'AL-34567-PUB', 16.00, 'SEED_TESTE'),
('[TESTE] Pinturas Cávado Lda', '509900089', 'Rua do Cávado, 15', '4740-010', 'Esposende', 'geral@pcavado.teste', '253000109', 'Nuno Silva', false, false, true, 'AL-45678-PUB', 15.00, 'SEED_TESTE'),
('[TESTE] Andaimes Alto Minho Lda', '509900097', 'EN13, km 80', '4910-100', 'Caminha', 'geral@andaimesam.teste', '258000110', 'Hugo Barros', false, false, true, 'AL-56789-PUB', 17.00, 'SEED_TESTE');

-- 2. Trabalhadores dos subempreiteiros (2 por empresa), sem email nem acesso à app
insert into colaboradores (nome, perfil_codigo, empresa_id, telefone, funcao, categoria, custo_hora, nif, nacionalidade,
                           cc_numero, cc_validade, data_admissao, ativo, notas)
select t.nome, 'COLABORADOR', e.id, t.tel, t.funcao, t.categoria, t.ch, t.nif, t.nac, t.cc, t.ccval::date, t.adm::date, true, 'SEED_TESTE'
  from (values
    ('[TESTE] Bruno Matos',     '[TESTE] Eletro Norte Instalações Lda', '912000001', 'Eletricista',     'Oficial 1.ª', 18.50, '299900002', 'Portuguesa', '12345678', '2027-01-15', '2022-03-01'),
    ('[TESTE] Diogo Teixeira',  '[TESTE] Eletro Norte Instalações Lda', '912000002', 'Eletricista',     'Oficial 2.ª', 16.00, '299900010', 'Portuguesa', '23456789', '2029-06-30', '2023-09-12'),
    ('[TESTE] Luís Carvalho',   '[TESTE] Climatiza Mais Lda',           '912000003', 'Técnico AVAC',    'Oficial 1.ª', 20.00, '299900029', 'Portuguesa', '34567890', '2026-12-31', '2021-01-04'),
    ('[TESTE] Rafael Gomes',    '[TESTE] Climatiza Mais Lda',           '912000004', 'Ajudante AVAC',   'Ajudante',    12.50, '299900037', 'Brasileira', null,       null,         '2024-05-20'),
    ('[TESTE] André Pinto',     '[TESTE] Serralharia Lima Lda',         '912000005', 'Serralheiro',     'Oficial 1.ª', 16.00, '299900045', 'Portuguesa', '45678901', '2028-02-10', '2019-07-15'),
    ('[TESTE] Vítor Rocha',     '[TESTE] Serralharia Lima Lda',         '912000006', 'Soldador',        'Oficial 2.ª', 15.00, '299900053', 'Portuguesa', '56789012', '2027-01-05', '2020-11-02'),
    ('[TESTE] Carlos Fernandes','[TESTE] Pinturas Cávado Lda',          '912000007', 'Pintor',          'Oficial 1.ª', 15.00, '299900061', 'Portuguesa', '67890123', '2030-08-22', '2018-04-09'),
    ('[TESTE] Igor Petrov',     '[TESTE] Pinturas Cávado Lda',          '912000008', 'Pintor',          'Oficial 2.ª', 13.50, '299900070', 'Ucraniana',  null,       null,         '2025-02-17'),
    ('[TESTE] Tomás Ribeiro',   '[TESTE] Andaimes Alto Minho Lda',      '912000009', 'Montador andaimes','Oficial 1.ª', 17.00, '299900088', 'Portuguesa', '78901234', '2026-12-28', '2022-10-03'),
    ('[TESTE] Hélio Moreira',   '[TESTE] Andaimes Alto Minho Lda',      '912000010', 'Montador andaimes','Ajudante',   12.00, '299900096', 'Portuguesa', '89012345', '2031-03-14', '2024-06-10')
  ) as t(nome, empresa, tel, funcao, categoria, ch, nif, nac, cc, ccval, adm)
  join empresas e on e.nome = t.empresa;

-- 3. Obras TS001..TS010
insert into obras (codigo, nome, cliente_id, dono_obra_id, morada, codigo_postal, localidade, diretor_obra_id, encarregado_id,
                   estado, data_adjudicacao, data_inicio, data_fim_prevista, data_fecho, valor_adjudicado, margem_prevista_pct,
                   pasta_sharepoint, notas, criado_por)
select o.codigo, o.nome, cl.id, dn.id, o.morada, o.cp, o.loc,
       (select id from colaboradores where nome = o.diretor and empresa_id = (select id from empresas where e_propria)),
       (select id from colaboradores where nome = o.encarregado and empresa_id = (select id from empresas where e_propria)),
       o.estado, o.adj::date, o.ini::date, o.fim::date, o.fecho::date, o.valor, o.margem,
       'https://h2plus.sharepoint.com/sites/teste/' || o.codigo, 'SEED_TESTE',
       (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('TS001', 'Instalação elétrica edifício Atlântico', '[TESTE] Construções Atlântico SA', '[TESTE] Imobiliária Ribeira Lda', 'Rua do Porto, 120', '4900-350', 'Viana do Castelo', 'Paulo Ferreira', 'Joaquim Marques', 'em_curso', '2026-09-15', '2026-10-01', '2027-03-31', null, 185000.00, 18.0),
    ('TS002', 'AVAC Hotel Douro Sul', '[TESTE] Hotel Douro Sul SA', null, 'Cais da Ribeira, 9', '4050-509', 'Porto', 'Paulo Ferreira', 'Augusto', 'em_curso', '2026-08-01', '2026-09-01', '2027-02-28', null, 242500.00, 15.5),
    ('TS003', 'Remodelação pavilhão Têxtil Minho', '[TESTE] Têxtil Minho Lda', '[TESTE] Têxtil Minho Lda', 'Zona Industrial, Lote 12', '4760-124', 'Vila Nova de Famalicão', 'Paulo Ferreira', 'Joaquim Marques', 'em_preparacao', '2026-12-10', null, '2027-06-30', null, 98000.00, 20.0),
    ('TS004', 'Iluminação pública Ponte Verde', '[TESTE] Construções Atlântico SA', '[TESTE] Município de Ponte Verde', 'Av. Central', '4990-062', 'Ponte de Lima', 'Paulo Ferreira', 'Augusto', 'em_curso', '2026-06-20', '2026-07-15', '2027-01-15', null, 67500.00, 22.0),
    ('TS005', 'Posto de transformação Ribeira', '[TESTE] Imobiliária Ribeira Lda', '[TESTE] Imobiliária Ribeira Lda', 'Av. da Liberdade, 45', '4710-251', 'Braga', 'Paulo Ferreira', 'Joaquim Marques', 'concluida', '2026-02-01', '2026-03-01', '2026-07-31', null, 54000.00, 17.0),
    ('TS006', 'Fotovoltaico cobertura Têxtil Minho', '[TESTE] Têxtil Minho Lda', '[TESTE] Têxtil Minho Lda', 'Zona Industrial, Lote 12', '4760-124', 'Vila Nova de Famalicão', 'Paulo Ferreira', 'Augusto', 'em_curso', '2026-10-05', '2026-11-02', '2027-01-31', null, 128900.00, 19.0),
    ('TS007', 'Escola Básica Ponte Verde - eletricidade', '[TESTE] Construções Atlântico SA', '[TESTE] Município de Ponte Verde', 'Rua da Escola, 2', '4990-100', 'Ponte de Lima', 'Paulo Ferreira', 'Joaquim Marques', 'suspensa', '2026-05-12', '2026-06-01', '2027-05-31', null, 310000.00, 12.0),
    ('TS008', 'Manutenção AVAC Hotel Douro Sul 2026', '[TESTE] Hotel Douro Sul SA', null, 'Cais da Ribeira, 9', '4050-509', 'Porto', 'Paulo Ferreira', 'Augusto', 'fechada', '2026-01-05', '2026-01-10', '2026-12-15', '2026-12-18', 24000.00, 25.0),
    ('TS009', 'Edifício habitacional Ribeira - lote 3', '[TESTE] Imobiliária Ribeira Lda', '[TESTE] Imobiliária Ribeira Lda', 'Rua das Flores, 30', '4710-300', 'Braga', 'Paulo Ferreira', 'Joaquim Marques', 'em_curso', '2026-07-01', '2026-08-01', '2027-08-31', null, 415000.00, 14.0),
    ('TS010', 'Carregadores VE parque Atlântico', '[TESTE] Construções Atlântico SA', null, 'Rua do Porto, 122', '4900-350', 'Viana do Castelo', 'Paulo Ferreira', 'Augusto', 'em_preparacao', '2026-12-15', null, '2027-03-15', null, 36500.00, 21.0)
  ) as o(codigo, nome, cliente, dono, morada, cp, loc, diretor, encarregado, estado, adj, ini, fim, fecho, valor, margem)
  join empresas cl on cl.nome = o.cliente
  left join empresas dn on dn.nome = o.dono;

-- 4. Subempreiteiros atribuídos às obras
insert into obra_empresas (obra_id, empresa_id, trabalhos, valor_contratado)
select ob.id, e.id, x.trabalhos, x.valor
  from (values
    ('TS001', '[TESTE] Eletro Norte Instalações Lda', 'Cablagem e quadros elétricos', 42000.00),
    ('TS001', '[TESTE] Andaimes Alto Minho Lda', 'Montagem de andaimes', 6500.00),
    ('TS002', '[TESTE] Climatiza Mais Lda', 'Instalação de condutas e UTA', 68000.00),
    ('TS002', '[TESTE] Serralharia Lima Lda', 'Suportes metálicos', 9800.00),
    ('TS004', '[TESTE] Eletro Norte Instalações Lda', 'Abertura de valas e cabos', 15000.00),
    ('TS006', '[TESTE] Serralharia Lima Lda', 'Estrutura dos painéis', 21000.00),
    ('TS006', '[TESTE] Andaimes Alto Minho Lda', 'Linha de vida e andaimes', 4200.00),
    ('TS007', '[TESTE] Pinturas Cávado Lda', 'Pintura de salas', 18500.00),
    ('TS009', '[TESTE] Pinturas Cávado Lda', 'Pintura interior e exterior', 32000.00),
    ('TS009', '[TESTE] Climatiza Mais Lda', 'Ventilação das frações', 27500.00)
  ) as x(obra, empresa, trabalhos, valor)
  join obras ob on ob.codigo = x.obra
  join empresas e on e.nome = x.empresa;

-- 5. Trabalhadores nas obras (o subempreiteiro tem de estar na obra)
insert into obra_trabalhadores (obra_id, colaborador_id, funcao, criado_por)
select ob.id, c.id, c.funcao, (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('TS001', '[TESTE] Bruno Matos'), ('TS001', '[TESTE] Diogo Teixeira'), ('TS001', '[TESTE] Tomás Ribeiro'),
    ('TS002', '[TESTE] Luís Carvalho'), ('TS002', '[TESTE] Rafael Gomes'), ('TS002', '[TESTE] André Pinto'),
    ('TS006', '[TESTE] Vítor Rocha'), ('TS006', '[TESTE] Hélio Moreira'),
    ('TS009', '[TESTE] Carlos Fernandes'), ('TS009', '[TESTE] Igor Petrov')
  ) as x(obra, nome)
  join obras ob on ob.codigo = x.obra
  join colaboradores c on c.nome = x.nome;

-- 6. Moradas de carga/descarga
insert into moradas_carga_descarga (descricao, morada, localidade, codigo_postal, distrito, contacto, telemovel, email, obra_id, observacoes)
select x.descricao, x.morada, x.loc, x.cp, x.distrito, x.contacto, x.tlm, x.email, ob.id, 'SEED_TESTE'
  from (values
    ('[TESTE] Estaleiro TS001', 'Rua do Porto, 120', 'Viana do Castelo', '4900-350', 'Viana do Castelo', 'Joaquim Marques', '913000001', null, 'TS001'),
    ('[TESTE] Hotel Douro Sul - cais de cargas', 'Rua da Alfândega, 4', 'Porto', '4050-029', 'Porto', 'Marta Reis', '913000002', 'manutencao@dourosul.teste', 'TS002'),
    ('[TESTE] Pavilhão Têxtil Minho - portão 2', 'Zona Industrial, Lote 12', 'Vila Nova de Famalicão', '4760-124', 'Braga', 'Jorge Faria', '913000003', null, 'TS003'),
    ('[TESTE] Armazém municipal Ponte Verde', 'Rua do Armazém, 1', 'Ponte de Lima', '4990-062', 'Viana do Castelo', 'Eng. Carlos Lima', '913000004', null, 'TS004'),
    ('[TESTE] Cobertura Têxtil Minho', 'Zona Industrial, Lote 12', 'Vila Nova de Famalicão', '4760-124', 'Braga', 'Augusto', '913000005', null, 'TS006'),
    ('[TESTE] Escola Básica Ponte Verde', 'Rua da Escola, 2', 'Ponte de Lima', '4990-100', 'Viana do Castelo', 'Joaquim Marques', '913000006', null, 'TS007'),
    ('[TESTE] Lote 3 Ribeira', 'Rua das Flores, 30', 'Braga', '4710-300', 'Braga', 'Joaquim Marques', '913000007', null, 'TS009'),
    ('[TESTE] Parque Atlântico', 'Rua do Porto, 122', 'Viana do Castelo', '4900-350', 'Viana do Castelo', 'Augusto', '913000008', null, 'TS010'),
    ('[TESTE] Armazém H2P Campos', 'Beco Serra da Quinta, Lote 7', 'Viana do Castelo', '4935-405', 'Viana do Castelo', 'Paulo Ferreira', '913000009', null, null),
    ('[TESTE] Posto de transformação Ribeira', 'Av. da Liberdade, 45', 'Braga', '4710-251', 'Braga', 'Ana Sousa', '913000010', 'obras@ribeira.teste', 'TS005')
  ) as x(descricao, morada, loc, cp, distrito, contacto, tlm, email, obra)
  left join obras ob on ob.codigo = x.obra;

-- 7. Documentos das obras (alguns caducados ou a caducar, para testar avisos)
insert into documentos_obra (tipo_codigo, obra_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_por)
select x.tipo, ob.id, x.descr, 'https://h2plus.sharepoint.com/sites/teste/' || x.obra || '/' || x.ficheiro, x.ficheiro,
       x.emissao::date, x.validade::date, 'SEED_TESTE', (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('contrato', 'TS001', 'Contrato de empreitada', 'contrato_TS001.pdf', '2026-09-20', null),
    ('pss', 'TS001', 'Plano de segurança e saúde', 'pss_TS001.pdf', '2026-09-28', null),
    ('seguro_obra', 'TS001', 'Apólice seguro de obra', 'seguro_TS001.pdf', '2026-10-01', '2027-01-05'),
    ('comunicacao_previa', 'TS002', 'Comunicação prévia ACT', 'cp_TS002.pdf', '2026-08-25', null),
    ('contrato', 'TS002', 'Contrato AVAC', 'contrato_TS002.pdf', '2026-08-05', null),
    ('licenca', 'TS004', 'Licença de ocupação da via pública', 'licenca_TS004.pdf', '2026-07-10', '2026-12-10'),
    ('seguro_obra', 'TS006', 'Apólice seguro de obra', 'seguro_TS006.pdf', '2026-11-01', '2027-11-01'),
    ('pss', 'TS007', 'Plano de segurança e saúde', 'pss_TS007.pdf', '2026-05-30', null),
    ('contrato', 'TS009', 'Contrato de empreitada lote 3', 'contrato_TS009.pdf', '2026-07-05', null),
    ('outro_obra', 'TS009', 'Ata de reunião de arranque', 'ata_TS009.pdf', '2026-08-02', null)
  ) as x(tipo, obra, descr, ficheiro, emissao, validade)
  join obras ob on ob.codigo = x.obra;

-- 8. Documentos dos subempreiteiros
insert into documentos_subempreiteiro (tipo_codigo, empresa_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_por)
select x.tipo, e.id, x.descr, 'https://h2plus.sharepoint.com/sites/teste/sub/' || x.ficheiro, x.ficheiro,
       x.emissao::date, x.validade::date, 'SEED_TESTE', (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('alvara', '[TESTE] Eletro Norte Instalações Lda', 'Alvará IMPIC', 'alvara_eletronorte.pdf', '2024-03-01', '2027-03-01'),
    ('nd_financas', '[TESTE] Eletro Norte Instalações Lda', 'Não dívida Finanças', 'ndf_eletronorte.pdf', '2026-10-01', '2027-01-01'),
    ('nd_seg_social', '[TESTE] Climatiza Mais Lda', 'Não dívida Segurança Social', 'ndss_climatiza.pdf', '2026-08-01', '2026-12-01'),
    ('seguro_at', '[TESTE] Climatiza Mais Lda', 'Seguro acidentes de trabalho', 'seguroat_climatiza.pdf', '2026-01-01', '2026-12-31'),
    ('seguro_rc', '[TESTE] Serralharia Lima Lda', 'Seguro responsabilidade civil', 'rc_serlima.pdf', '2026-04-01', '2027-04-01'),
    ('certidao_permanente', '[TESTE] Serralharia Lima Lda', 'Certidão permanente', 'cert_serlima.pdf', '2026-02-15', '2027-02-15'),
    ('folha_ss', '[TESTE] Pinturas Cávado Lda', 'Folha de remunerações novembro', 'folhass_pcavado.pdf', '2026-12-05', null),
    ('alvara', '[TESTE] Pinturas Cávado Lda', 'Alvará IMPIC', 'alvara_pcavado.pdf', '2023-06-01', '2028-06-01'),
    ('seguro_at', '[TESTE] Andaimes Alto Minho Lda', 'Seguro acidentes de trabalho', 'seguroat_andaimes.pdf', '2026-06-01', '2027-06-01'),
    ('outro_empresa', '[TESTE] Andaimes Alto Minho Lda', 'Certificado de montagem de andaimes', 'cert_andaimes.pdf', '2025-11-10', null)
  ) as x(tipo, empresa, descr, ficheiro, emissao, validade)
  join empresas e on e.nome = x.empresa;

-- 9. Documentos dos trabalhadores
insert into documentos_trabalhador (tipo_codigo, colaborador_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_por)
select x.tipo, c.id, x.descr, 'https://h2plus.sharepoint.com/sites/teste/trab/' || x.ficheiro, x.ficheiro,
       x.emissao::date, x.validade::date, 'SEED_TESTE', (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('cartao_cidadao', '[TESTE] Bruno Matos', 'Cartão de cidadão', 'cc_bmatos.pdf', '2022-01-15', '2027-01-15'),
    ('ficha_aptidao', '[TESTE] Bruno Matos', 'Ficha de aptidão médica', 'apt_bmatos.pdf', '2025-11-20', '2026-11-20'),
    ('formacao_sst', '[TESTE] Diogo Teixeira', 'Formação SST 8h', 'sst_dteixeira.pdf', '2026-03-10', '2029-03-10'),
    ('certificado_profissional', '[TESTE] Luís Carvalho', 'Certificado técnico de gases fluorados', 'cert_lcarvalho.pdf', '2023-05-05', '2028-05-05'),
    ('titulo_residencia', '[TESTE] Rafael Gomes', 'Título de residência', 'tr_rgomes.pdf', '2025-01-10', '2027-01-10'),
    ('ficha_epi', '[TESTE] André Pinto', 'Ficha de entrega de EPI', 'epi_apinto.pdf', '2026-09-01', null),
    ('ficha_aptidao', '[TESTE] Vítor Rocha', 'Ficha de aptidão médica', 'apt_vrocha.pdf', '2026-02-01', '2027-02-01'),
    ('passaporte', '[TESTE] Igor Petrov', 'Passaporte', 'pass_ipetrov.pdf', '2021-04-12', '2031-04-12'),
    ('formacao_sst', '[TESTE] Tomás Ribeiro', 'Formação trabalhos em altura', 'altura_tribeiro.pdf', '2024-12-01', '2026-12-30'),
    ('outro_pessoa', '[TESTE] Hélio Moreira', 'Declaração de formação andaimes', 'decl_hmoreira.pdf', '2025-06-15', null)
  ) as x(tipo, nome, descr, ficheiro, emissao, validade)
  join colaboradores c on c.nome = x.nome;

-- 10. Registos de horas (custo = custo/hora × horas × acréscimos, como a app grava)
insert into registos_horas (data, tipo, obra_id, colaborador_id, h_normal, h_extra, h_noturna, h_sab, estadia, obs, custo_hora, custo, criado_por)
select x.data::date, x.tipo, ob.id, c.id, x.hn, x.he, x.hnt, x.hs, x.estadia, 'SEED_TESTE ' || x.obs, c.custo_hora,
       round(coalesce(c.custo_hora, 0) * (x.hn
             + x.he  * (select fator from fatores_horas where campo = 'h_extra')
             + x.hnt * (select fator from fatores_horas where campo = 'h_noturna')
             + x.hs  * (select fator from fatores_horas where campo = 'h_sab')), 2),
       (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from (values
    ('2026-12-14', 'obra', 'TS001', '[TESTE] Bruno Matos', 8, 2, 0, 0, false, 'cablagem piso 1'),
    ('2026-12-14', 'obra', 'TS001', '[TESTE] Diogo Teixeira', 8, 0, 0, 0, false, 'cablagem piso 1'),
    ('2026-12-15', 'obra', 'TS001', '[TESTE] Tomás Ribeiro', 8, 0, 0, 0, false, 'andaime fachada norte'),
    ('2026-12-15', 'obra', 'TS002', '[TESTE] Luís Carvalho', 8, 1, 0, 0, true, 'montagem UTA'),
    ('2026-12-16', 'obra', 'TS002', '[TESTE] Rafael Gomes', 8, 0, 0, 0, true, 'condutas piso 3'),
    ('2026-12-16', 'obra', 'TS002', '[TESTE] André Pinto', 6, 0, 2, 0, false, 'suportes cobertura'),
    ('2026-12-17', 'obra', 'TS006', '[TESTE] Vítor Rocha', 8, 0, 0, 0, false, 'estrutura painéis'),
    ('2026-12-19', 'obra', 'TS006', '[TESTE] Hélio Moreira', 0, 0, 0, 6, false, 'linha de vida (sábado)'),
    ('2026-12-18', 'obra', 'TS009', '[TESTE] Carlos Fernandes', 8, 0, 0, 0, false, 'pintura fração A'),
    ('2026-12-18', 'formacao', null, '[TESTE] Igor Petrov', 8, 0, 0, 0, false, 'formação SST')
  ) as x(data, tipo, obra, nome, hn, he, hnt, hs, estadia, obs)
  join colaboradores c on c.nome = x.nome
  left join obras ob on ob.codigo = x.obra;

-- 11. Documentos de compras (circuito REQ → PC → ENC → GR → FF) na série 2026
create temp table _seed_docs (ref text primary key, tipo text, numero int, obra text, fornecedor_nif text, estado text, data date, obs text) on commit drop;
insert into _seed_docs values
  ('REQ1', 'REQ', 1, 'TS001', null, 'fechado', '2026-12-01', 'Material elétrico piso 1'),
  ('REQ2', 'REQ', 2, 'TS002', null, 'aberto',  '2026-12-15', 'Material AVAC piso 3'),
  ('REQ3', 'REQ', 3, 'TS006', null, 'fechado', '2026-12-05', 'Fixações para painéis'),
  ('PC1',  'PC',  1, 'TS002', null, 'aberto',  '2026-12-16', 'Cotação condutas'),
  ('ENC1', 'ENC', 1, 'TS001', null, 'fechado', '2026-12-03', 'Encomenda material elétrico'),
  ('ENC2', 'ENC', 2, 'TS006', null, 'fechado', '2026-12-07', 'Encomenda fixações'),
  ('ENC3', 'ENC', 3, 'TS009', null, 'anulado', '2026-12-10', 'Encomenda anulada (teste)'),
  ('GR1',  'GR',  1, 'TS001', null, 'fechado', '2026-12-09', 'Receção parcial material elétrico'),
  ('GR2',  'GR',  2, 'TS006', null, 'fechado', '2026-12-12', 'Receção fixações'),
  ('FF1',  'FF',  1, 'TS001', null, 'aberto',  '2026-12-18', 'Fatura material elétrico');

-- fornecedores reais (os 4 primeiros ativos com NIF), só associados a documentos de teste
with f as (select id, row_number() over (order by nome) n from fornecedores where nif is not null limit 4)
update _seed_docs s set fornecedor_nif = (select id::text from f where n = case s.obra when 'TS001' then 1 when 'TS002' then 2 when 'TS006' then 3 else 4 end)
 where s.tipo <> 'REQ';

do $$ begin
  if exists (select 1 from documentos d join conf_documentos c on c.id = d.tipo_documento_id join series se on se.id = d.serie_id
              join _seed_docs s on s.tipo = c.codigo and s.numero = d.numero where se.nome = '2026') then
    raise exception 'Já há documentos reais com estes números na série 2026. Ajusta os números em _seed_docs.';
  end if;
end $$;

insert into documentos (tipo_documento_id, serie_id, numero, data, fornecedor_id, obra_id, morada_descarga_id, responsavel_id,
                        observacoes, estado, fechado_em, criado_por)
select c.id, (select id from series where nome = '2026'), s.numero, s.data, s.fornecedor_nif::uuid, ob.id,
       (select m.id from moradas_carga_descarga m where m.obra_id = ob.id and m.observacoes = 'SEED_TESTE' limit 1),
       ob.encarregado_id, 'SEED_TESTE ' || s.obs, s.estado,
       case when s.estado = 'fechado' then s.data + time '17:00' end,
       (select id from colaboradores where nome = 'Paulo Ferreira' limit 1)
  from _seed_docs s
  join conf_documentos c on c.codigo = s.tipo
  join obras ob on ob.codigo = s.obra;

-- 12. Linhas dos documentos (2 por documento, com artigos reais do catálogo)
create temp table _seed_linhas (doc text, ordem int, art_n int, qtd numeric, preco numeric, desconto numeric) on commit drop;
insert into _seed_linhas values
  ('REQ1', 10, 1, 100, 0, 0),   ('REQ1', 20, 2, 20, 0, 0),
  ('REQ2', 10, 3, 50, 0, 0),    ('REQ2', 20, 4, 10, 0, 0),
  ('REQ3', 10, 5, 200, 0, 0),   ('REQ3', 20, 6, 40, 0, 0),
  ('PC1',  10, 3, 50, 12.40, 0),('PC1',  20, 4, 10, 85.00, 5),
  ('ENC1', 10, 1, 100, 1.35, 10),('ENC1', 20, 2, 20, 24.90, 10),
  ('ENC2', 10, 5, 200, 0.42, 0), ('ENC2', 20, 6, 40, 3.80, 0),
  ('ENC3', 10, 7, 15, 19.00, 0), ('ENC3', 20, 8, 5, 140.00, 0),
  ('GR1',  10, 1, 60, 1.35, 10), ('GR1',  20, 2, 20, 24.90, 10),
  ('GR2',  10, 5, 200, 0.42, 0), ('GR2',  20, 6, 40, 3.80, 0),
  ('FF1',  10, 1, 60, 1.35, 10), ('FF1',  20, 2, 20, 24.90, 10);

with a as (select id, referencia, designacao, unidade, row_number() over (order by referencia) n
             from artigos where unidade in (select codigo from unidades_medida) limit 8)
insert into documentos_linhas (documento_id, ordem, artigo_id, referencia, designacao, quantidade, unidade, preco_unitario, desconto_pct, iva_pct)
select d.id, l.ordem, a.id, left(a.referencia, 50), a.designacao, l.qtd, a.unidade, l.preco, l.desconto, 23
  from _seed_linhas l
  join _seed_docs s on s.ref = l.doc
  join conf_documentos c on c.codigo = s.tipo
  join documentos d on d.tipo_documento_id = c.id and d.numero = s.numero and d.serie_id = (select id from series where nome = '2026')
  join a on a.n = l.art_n;

-- 13. Ligações entre linhas (o que cada documento satisfez do anterior)
with li as (
  select s.ref, l.ordem, l.id
    from documentos_linhas l join documentos d on d.id = l.documento_id
    join conf_documentos c on c.id = d.tipo_documento_id
    join _seed_docs s on s.tipo = c.codigo and s.numero = d.numero
   where d.observacoes like 'SEED_TESTE%')
insert into documentos_linhas_ligacoes (linha_origem_id, linha_destino_id, quantidade)
select o.id, de.id, x.qtd
  from (values
    ('REQ1', 10, 'ENC1', 10, 100), ('REQ1', 20, 'ENC1', 20, 20),
    ('REQ3', 10, 'ENC2', 10, 200), ('REQ3', 20, 'ENC2', 20, 40),
    ('ENC1', 10, 'GR1', 10, 60),   ('ENC1', 20, 'GR1', 20, 20),
    ('ENC2', 10, 'GR2', 10, 200),  ('ENC2', 20, 'GR2', 20, 40),
    ('GR1', 10, 'FF1', 10, 60),    ('GR1', 20, 'FF1', 20, 20)
  ) as x(o_ref, o_ordem, d_ref, d_ordem, qtd)
  join li o on o.ref = x.o_ref and o.ordem = x.o_ordem
  join li de on de.ref = x.d_ref and de.ordem = x.d_ordem;

-- 14. Famílias dos fornecedores usados nos documentos de teste (para os mapas/cotações por família).
-- A tabela não tem campo de notas: limpar.sql apaga os pares gravados em _seed_fornecedor_familias.
create table if not exists _seed_fornecedor_familias (fornecedor_id uuid, familia_codigo text);
alter table _seed_fornecedor_familias enable row level security;
with f as (select distinct fornecedor_nif::uuid id from _seed_docs where fornecedor_nif is not null),
     fam as (select codigo, row_number() over (order by codigo) n from familias),
     pares as (
       select f.id, fam.codigo from (select id, row_number() over (order by id) k from f) f
       join fam on fam.n between (f.k - 1) * 3 + 1 and (f.k - 1) * 3 + case when f.k <= 2 then 3 else 2 end),
     novos as (
       insert into fornecedor_familias (fornecedor_id, familia_codigo)
       select id, codigo from pares on conflict do nothing returning fornecedor_id, familia_codigo)
insert into _seed_fornecedor_familias select * from novos;

commit;
