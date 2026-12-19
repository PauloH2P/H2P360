# Análise da webapp atual H2P (h2pwebapp)

> Base para a nova versão no H2P360. Levantamento feito a 19-12-2026, apenas em consulta (nada foi gravado na app).
> App atual: `http://192.168.1.13:8101/h2pwebapp/plataforma/` (rede interna, HTTP).

## 1. Módulos existentes

| Módulo | Página | O que faz | Observações |
|---|---|---|---|
| Home / Dashboard | `web_home.html` | Documentos a expirar em 3 colunas: Funcionários, Empresas, Obras | Todos os cartões a vermelho, quer o documento já tenha expirado (ex.: 26-01-2025), quer só expire em jan/2027. A coluna Obras está vazia. |
| Obras | `web_obras.html` | Lista por código IExxx, cliente e data de fim, com filtro ano/mês e Exportar XLS | Cada linha tem Documentos, uma caixa "Inactiva" e uma seta para as horas do mês. Não mostra valor, estado nem diretor de obra. |
| Documentos da obra | (a partir de Obras) | Zona para largar ficheiros (upload) | Sem lista, tipos ou validades (verificado na IE117). |
| Registos de horas | `web_registoshoras.html` | Um cartão por dia/funcionário com 9 campos (normal, extra e noturna × dia útil/sábado/domingo), Estadia, Obs. e editar | Só dezembro tem mais de 100 mil caracteres de cartões, sem totais. Férias e ausências aparecem lançadas como "obras". Não há valores em €. |
| Empresas | `web_subempreiteiros.html` | Subempreiteiros com Obras, Documentos e Funcionários | Nomes repetidos, NIF e morada em falta, um "null" à vista; há empresas sem funcionários. |
| Utilizadores | `web_utilizadores.html` | Perfis: Funcionário, Subempreiteiro, Requisições, Admin, Web, Inactivo | São caixas soltas sem lógica entre si. Ex.: um utilizador tem todas as permissões e está ao mesmo tempo inativo. |

### Campos do registo de horas (editor)
Data · Horas · Ext. · Ext. Not. · Sábado · Sab. Ext. · Sab. Not. · Domingo · Dom. Ext. · Dom. Not. · Obs. · Estadia

## 2. Problemas e propostas para o H2P360

| # | Problema | Proposta |
|---|---|---|
| 1 | Alertas de validade todos iguais | 3 estados: 🔴 expirado, 🟠 expira em ≤30 dias, 🟢 OK, com contagem por empresa |
| 2 | Horas sem custo | Custo/hora por funcionário ou empresa → **custo de mão de obra por obra**, ligado ao controlo de margem |
| 3 | Horas sem totais | Vista em grelha (funcionário × dia) com totais por obra, mês e empresa |
| 4 | Férias e ausências tratadas como obras | Campo "Tipo de registo": Obra / Férias / Falta / Formação |
| 5 | Obras sem dados de gestão | Ficha de obra: valor adjudicado, comprometido, faturado, margem prevista e diretor de obra |
| 6 | Dados das empresas sujos | NIF obrigatório e validado, sem duplicados, sem "null" |
| 7 | Acentos estragados ("FinanÃ§as") e ID colado ao nome do ficheiro | Gravar em UTF-8 e guardar o nome original do ficheiro |
| 8 | Permissões confusas | Perfis fixos: Admin, Direção de Obra, Orçamentação, Encarregado, Subempreiteiro |
| 9 | Seletor de ano até 2100 | Limitar ao ano atual ± 2 |
| 10 | App só por HTTP na rede interna | H2P360 na Vercel: HTTPS, login e acesso fora do escritório |

## 3. Funcionalidades novas a acrescentar

- **Integração orçamento → compras → Auto**: mapa comparativo, encomendas e custo real + comprometido por obra.
- **Registo de horas em telemóvel** pelo encarregado, com custo calculado logo no lançamento.
- **Portal do subempreiteiro**: cada empresa carrega os seus documentos e recebe aviso antes de expirarem.
- **Dashboard de margem por obra**, em vez do dashboard atual, feito só de documentos.

## 4. Próximo passo proposto

Ficha de obra com custo de mão de obra calculado a partir dos registos de horas.
