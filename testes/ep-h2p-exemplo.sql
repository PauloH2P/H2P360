-- Base antiga inventada, com a forma da EP_H2P, para testar scripts/sqlserver/passar-compras.mjs (dados fictícios).
IF DB_ID('EP_TESTE') IS NOT NULL BEGIN ALTER DATABASE EP_TESTE SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE EP_TESTE; END;
CREATE DATABASE EP_TESTE COLLATE Latin1_General_CI_AS;
GO
USE EP_TESTE;
CREATE TABLE CABECDOC (intid int PRIMARY KEY, documentointid int, numero int, obra nvarchar(100), fornecedor nvarchar(100), moradaintid int, responsavelnome nvarchar(255), observacoes nvarchar(4000),
  fechado bit, fechoautomatico bit, criadoem datetime2(3), totalliquido decimal(18,2), totalbaseiva decimal(18,2), totaliva decimal(18,2));
CREATE TABLE LINHASDOC (intid int PRIMARY KEY, cabecdocintid int, linha int, referencia nvarchar(100), designacao nvarchar(250), unidade nvarchar(20), quantidade decimal(18,4), precounitario decimal(18,4), desconto decimal(7,4), taxaiva decimal(7,4));
CREATE TABLE LIGACOESDOC (origemlinhaintid int, destinolinhaintid int, quantidade decimal(18,4));
CREATE TABLE FORNECEDORES (codigocliente nvarchar(50), nomecliente nvarchar(200), morada nvarchar(250), localidade nvarchar(120), codigopostal nvarchar(120), numcontribuinte nvarchar(50), tlmvl nvarchar(50), email nvarchar(200), inactivo bit);
SELECT * INTO CLIENTES FROM FORNECEDORES;
CREATE TABLE ARTIGOS (codigoartigo nvarchar(60), nomeartigo nvarchar(250), codigofamilia nvarchar(50), unidade nvarchar(20), marca nvarchar(120), inactivo bit, ultprecocusto decimal(18,6));
CREATE TABLE FAMILIAS (codigofamilia nvarchar(50), nomefamilia nvarchar(150), inactivo bit);
CREATE TABLE MORADASCARGADESCARGA (intid int, codigo nvarchar(50), szadrsdesc nvarchar(200), morada nvarchar(250), localidade nvarchar(120), codigopostal nvarchar(120), distrito nvarchar(120), obs nvarchar(max),
  contacto nvarchar(120), tlmvl nvarchar(50), email nvarchar(200), codpais nvarchar(20), pais nvarchar(120), inactivo bit);
CREATE TABLE OBRAS (fref nvarchar(50), nmfref nvarchar(200), cliente nvarchar(50), clientenome nvarchar(200), morada nvarchar(250), localidade nvarchar(120), codigopostal nvarchar(30), u_datainic datetime, u_datafim datetime, datafecho date, terminada bit);
GO
INSERT INTO FAMILIAS VALUES (N'ZZT', N'Família de teste', 0);
INSERT INTO ARTIGOS VALUES (N'ZZ-1', N'Cabo de teste', N'ZZT', N'MT', NULL, 0, 1.25), (N'ZZ-2', N'Abraçadeira', N'ZZT', NULL, NULL, 0, 0);
INSERT INTO FORNECEDORES VALUES (N'9901', N'Fornecedor Teste A', NULL, NULL, NULL, N'509999901', NULL, N'null', 0), (N'9902', N'Fornecedor Teste B', N'Rua 1', N'Porto', N'4000-001', N'', NULL, NULL, 0);
INSERT INTO CLIENTES VALUES (N'C1', N'Cliente Teste Um', NULL, NULL, NULL, N'509999911', NULL, NULL, 0), (N'C2', N'Cliente Teste Dois', NULL, NULL, NULL, NULL, NULL, NULL, 0);
INSERT INTO OBRAS VALUES (N'IE901', N'Obra teste 1', N'C1', N'Cliente Teste Um', NULL, NULL, NULL, '2026-10-01', NULL, NULL, 0), (N'IE902', N'Obra teste 2', NULL, N'cliente teste dois', NULL, NULL, NULL, '1900-01-01', NULL, NULL, 0);
INSERT INTO MORADASCARGADESCARGA VALUES (7, N'M7', N'Estaleiro', N'Rua 2', N'Braga', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0);
INSERT INTO CABECDOC VALUES
 (1, 1, 5001, N'IE901', N'9901', 7, N'Pessoa Que Não Existe', N'Entregar de manhã', 1, 1, '2026-10-20 00:30', 125.00, 100.00, 23.00),
 (2, 1, 5002, N'IE902', N'9902', NULL, N'', N'', 0, 0, '2026-11-05 10:00', 4.11, 4.11, 0.95),
 (3, 8, 1, N'IE901', N'9901', NULL, N'', N'', 0, 0, '2026-11-06 10:00', 125.00, 100.00, 23.00),
 (4, 1, 5003, N'IE901', N'9901', NULL, N'', N'', 1, 0, '2026-12-01 10:00', 30.00, 30.00, 6.90),
 (5, 1, 5004, N'IE901', N'9901', NULL, N'', N'', 0, 0, '2026-12-02 10:00', 125.00, 100.00, 33.00),
 (6, 8, 2, N'IE901', N'9901', NULL, N'', N'', 0, 0, '2026-12-03 10:00', 30.00, 30.00, 6.90);
INSERT INTO LINHASDOC VALUES (1, 1, 1, N'ZZ-1', N'Cabo de teste', N'MTS', 100, 1.25, 20, 23), (2, 2, 1, N'ZZ-2', N'Abraçadeira', N'CEN', 1.2345, 3.3300, 0, 22.9999), (3, 3, 1, N'zz-1', N'Cabo de teste', N'M', 100, 1.25, 20, 23), (4, 4, 1, N'SEM-FICHA', N'Artigo sem ficha', N'UNI', 3, 10, 0, 23),
 (5, 5, 1, N'ZZ-1', N'Cabo de teste', N'M', 100, 1.25, 20, 33), (6, 6, 1, N'SEM-FICHA', N'Artigo sem ficha', N'UN', 3, 10, 0, 23);
INSERT INTO LIGACOESDOC VALUES (1, 3, 100), (1, 5, 100); -- 5004 é um duplicado da 5001
CREATE USER h2p360_app FOR LOGIN h2p360_app; ALTER ROLE db_datareader ADD MEMBER h2p360_app;
GO
