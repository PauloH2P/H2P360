# Análise do Portal Interno H2P (base para o H2P360)

**Data:** 19/12/2026
**Âmbito:** portal interno atual (`/h2p360/` no servidor local): Dashboard, Documentos, Obras, Artigos, Fornecedores e Configurações.
**Método:** só leitura das páginas, sem alterações.

---

## 1. 🔴 Segurança (obrigatório antes de produção)

| # | Problema | Risco | Requisito H2P360 |
|---|---|---|---|
| S1 | O "lembrar login" guarda o utilizador e a **password em texto simples** no `localStorage` (`portalSavedLogin`) | Qualquer script ou pessoa com acesso ao PC consegue lê-la | Usar sessão com token/cookie `httpOnly` com validade. **Nunca** guardar a password no browser |
| S2 | A chave da API NIF.PT aparece por inteiro em Configurações | Fica exposta a qualquer utilizador da página | Guardar a chave só no servidor (variável de ambiente) e mostrar mascarada (`••••1234`) |
| S3 | O portal corre em `http://` e o browser chama diretamente o webservice do ERP (`/webapih2p/dataerpservice.asmx`) | Credenciais e dados circulam sem encriptação, e o ERP fica exposto | Usar HTTPS e pôr uma API intermédia (server-side) entre o frontend e o ERP |
| S4 | Não há perfis de acesso visíveis por módulo | Todos veem tudo, incluindo Configurações | Permissões por perfil (admin, direção de obra, compras, orçamentação) |

## 2. 🟠 Dados e funcionalidade

| Área | Situação atual | Requisito H2P360 |
|---|---|---|
| Dashboard | "Obras fechadas em 2026" = 0, porque nenhuma obra está marcada como terminada | Fluxo para fechar obra (estado + data de fecho) |
| Dashboard | Só mostra compras (encomendas e guias). Não há margem, custo nem faturação por obra | Página **Controlo de Obra**: orçado vs. comprometido vs. real vs. faturado, com margem prevista no fim da obra |
| Encomendas | 180 de 229 estão abertas (79%) e 35 estão a 0,00 € | Alerta para encomendas a 0 €. Fecho automático quando as guias satisfazem a quantidade total |
| Obras | Das 100 ativas: 50 sem responsável, 76 sem localidade e 22 sem cliente. A coluna Cliente mostra o nº e não o nome | Campos obrigatórios (cliente, responsável, localidade). Mostrar o nome do cliente |
| Fornecedores | 407 fornecedores, quase todos sem email nem telemóvel | Email obrigatório nos fornecedores ativos, para automatizar os pedidos de cotação |
| Fornecedores | Sem ligação a famílias | Tabela fornecedor ↔ família, para gerar automaticamente as listas de pedidos de cotação |
| Artigos | 307 artigos, muitos sem unidade e com preço de custo 0 | Unidade obrigatória. Último preço de custo atualizado a partir das guias de entrada |
| Configurações | "Pasta de ficheiros de obras" vazia, por isso a cópia automática do PDF está desligada | Guardar automaticamente o PDF da encomenda em `04_COMPRAS/43_PEDIDOS DE MATERIAL` da obra (SharePoint) |

## 3. 🟡 Usabilidade e desempenho

| Problema | Requisito H2P360 |
|---|---|
| Cada pedido ao ERP demora cerca de 3,8 s, e o dashboard faz 4 pedidos | Pedidos em paralelo, cache curta no servidor e indicador de carregamento |
| As tabelas partem texto a meio ("Abert/o", "Edit/ar", "RESPONSÁ/VEL") | Larguras mínimas por coluna. Em mobile, mostrar cartões em vez de tabela |
| Há 4 botões por linha nos Documentos (Duplicar, Abrir, PDF, Imprimir) | Ação principal "Abrir" e menu "⋯" para as restantes |
| Formatos de valor inconsistentes ("1599,56" e "16 244,46") | Formato único `pt-PT`: `1 599,56 €` |
| As versões de cache do menu e dos ficheiros JS/CSS não coincidem (v14 vs v29–31) | Versionamento automático por build (resolvido de raiz com Next.js) |
| Faltam filtros nos Documentos | Filtros por obra, fornecedor, data e estado, mais exportação para Excel |
| A pesquisa é genérica | Pesquisa global (obra, documento, fornecedor, artigo) |

## 4. Prioridades

1. **Segurança:** S1–S4.
2. **Limpeza de dados:** obras (responsável, cliente, estado/fecho) e emails dos fornecedores principais.
3. **Controlo de Obra:** custo real + comprometido + faturado e margem prevista.
4. **Automação de compras:** fornecedores por família → pedidos de cotação → encomenda → PDF na pasta da obra.
5. **Usabilidade:** tabelas, filtros, formatos e desempenho.

## 5. Dados de referência (19/12/2026)

| Indicador | Valor |
|---|---|
| Obras (total / ativas) | 119 / 100 |
| Encomendas abertas | 180 |
| Encomendas em dezembro 2026 | 47 (45 047,24 €) |
| Guias de entrada em dezembro 2026 | 19 (24 155,75 €) |
| Fornecedores | 407 |
| Artigos | 307 |
