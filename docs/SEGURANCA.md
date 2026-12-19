# Segurança da H2P360

Relatório da revisão de segurança de 19/12/2026 e descrição das proteções. Atualizar sempre que se mexer em autenticação, permissões ou infraestrutura.

## Resumo

- A autenticação deixou de usar o Supabase Auth. Contas, sessões, links de password e registo de segurança estão em tabelas Postgres normais (`contas`, `sessoes`, `tokens_password`, `eventos_seguranca`, `limites_pedidos`). Para mudar para um servidor próprio basta apontar `DATABASE_URL` para outro Postgres e aplicar as migrações.
- A app liga-se à base de dados com um papel próprio (`h2p360_app`) e todas as consultas são parametrizadas. As permissões (quem vê e mexe em quê) passaram das políticas RLS do Supabase para o código da app, em `src/lib/dados/`.
- Depois da migração `0006`, a API pública do Supabase (chave "publishable") deixa de dar acesso a qualquer tabela ou função.
- 12 testes unitários e 28 testes de ponta a ponta (browser real contra a app e uma BD local) passam. Ver "Testes" no fim.

## Os 27 pontos

| # | Ponto | Estado | Como está feito |
|---|---|---|---|
| 1 | Autenticação de verdade | Feito | Login no servidor (`src/app/login/acoes.ts`). Sessão validada na BD em cada pedido (`getSessao`). Mensagem igual para email inexistente e password errada, com o mesmo tempo de resposta. |
| 2 | Chaves de API escondidas | Feito | Nenhuma chave no browser. `DATABASE_URL` e SMTP só no servidor, como variáveis "sensitive" no Vercel. O SDK do Supabase e as chaves `NEXT_PUBLIC_SUPABASE_*` deixam de ser usados. |
| 3 | Banco de dados protegido | Feito (falta aplicar `0006`) | Papel `h2p360_app` só com SELECT/INSERT/UPDATE/DELETE no esquema `public`. RLS ligado em todas as tabelas. `0006` retira todo o acesso a `anon`/`authenticated` e apaga as 7 funções SECURITY DEFINER que o Security Advisor do Supabase assinalava. |
| 4 | HTTPS obrigatório | Feito | O Vercel força HTTPS. HSTS de 2 anos com `includeSubDomains; preload`. O proxy redireciona `http`→`https` (308) num servidor próprio. CSP com `upgrade-insecure-requests`. `APP_URL` tem de ser `https://` em produção, senão a app não arranca. |
| 5 | Hash nas senhas | Feito | scrypt (N=2^17, r=8, p=1, sal aleatório de 16 bytes). As passwords antigas do Supabase (bcrypt) são aceites e convertidas para scrypt no primeiro login. Mínimo de 10 caracteres, lista de passwords comuns, não pode conter o email, e é recusada se aparecer em fugas de dados (Have I Been Pwned, só sai o início do hash). |
| 6 | Formulários validados no servidor | Feito | Todas as ações usam esquemas `zod` (`src/lib/validacao.ts`): tamanhos máximos, ids, datas, km inteiros ≥ 0, custos ≥ 0 com 2 casas, enums, matrícula, telefone, caracteres de controlo removidos. |
| 7 | Proteção contra XSS | Feito | O React escapa sempre o texto (não há `dangerouslySetInnerHTML`). Content-Security-Policy com nonce por pedido e `strict-dynamic`: scripts injetados não correm. Cookie de sessão HttpOnly. |
| 8 | Monitoramento de atividade suspeita | Feito | Tabela `eventos_seguranca` (entradas, falhas, bloqueios, CSRF, limites, acessos negados, ações de admin). Página **Segurança** (admin) com alertas das últimas 24 h, IPs com ≥10 falhas e sessões ativas. Email para `ALERTA_EMAIL` em eventos críticos, se o SMTP estiver configurado. |
| 9 | Rotas de admin trancadas | Feito | `exigirAdmin()` em todas as páginas e ações de admin, verificado no servidor; tentativas ficam registadas. Colaboradores só veem as suas ferramentas e viaturas (devolve 404 para as dos outros). |
| 10 | Consultas parametrizadas | Feito | Todo o SQL usa `sql\`...\`` da biblioteca `postgres`, que envia os valores como parâmetros. Pesquisas `ILIKE` escapam `%` e `_`. Antes, a pesquisa de ferramentas montava um filtro de texto com o que o utilizador escrevia. |
| 11 | Variáveis de ambiente conferidas | Feito | `src/lib/env.ts` valida tudo no arranque e falha com mensagem clara, sem mostrar valores. `.env*` está no `.gitignore`; só `.env.example` (sem segredos) está no Git. |
| 12 | Limite de requisições | Feito | Guardado em Postgres (funciona com várias instâncias). Login: 20 por IP e 10 por email em 15 min. Recuperar password: 5 por IP / 15 min e 3 por email / hora. Definir password: 10 por IP / 15 min. Escritas: 60 por minuto por pessoa. Bloqueio da conta 15 min após 5 passwords erradas. |
| 13 | CORS restrito | Feito | Sem cabeçalhos CORS por omissão. Em `/api` só a própria app e as origens em `CORS_ORIGENS`; o resto recebe 403 e fica registado. |
| 14 | Cabeçalhos de segurança | Feito | CSP com nonce, HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`. Sem `X-Powered-By`. `Cache-Control: private, no-store` nas páginas. |
| 15 | Cookies de sessão protegidos | Feito | `__Host-h2p360_sessao`: HttpOnly, Secure, SameSite=Lax, Path=/. Token aleatório de 256 bits; na BD só fica o SHA-256. Duração máxima 7 dias, termina com 48 h sem uso. Logout, mudança de password, desativação ou mudança de perfil terminam as sessões no servidor. |
| 16 | Proteção contra CSRF | Feito | Três camadas: cookie SameSite=Lax; o proxy recusa qualquer POST sem `Origin` da própria app ou com `Sec-Fetch-Site` de outro site (o Next.js deixava passar pedidos sem `Origin`); e a verificação de origem própria das Server Actions do Next.js. |
| 17 | Link de redefinir senha que expira | Feito | Uso único, gasto de forma atómica. 60 min quando pedido por email, 24 h quando gerado pelo administrador. Só o SHA-256 fica na BD. Pedir um novo invalida os anteriores. Usar o link termina todas as sessões. A página não envia o token noutros sites (`no-referrer`). |
| 18 | Upload com tipo e tamanho limitados | Pronto a usar | Ainda não há uploads na app. `src/lib/seguranca/upload.ts` confirma o tipo pelo conteúdo do ficheiro (JPEG, PNG, WebP, PDF), limita a 5 MB e gera um nome no servidor. Corpo das Server Actions limitado a 6 MB. |
| 19 | Preços e pagamentos conferidos | Não se aplica / feito para custos | Não há pagamentos. Os custos da frota são validados no servidor (≥ 0, ≤ 1 000 000 €, 2 casas decimais) e os totais são calculados no servidor. |
| 20 | Modo debug desligado em produção | Feito | Build de produção sem source maps no browser. Os erros da BD já não são mostrados ao utilizador (antes eram): aparece uma mensagem genérica e o detalhe vai só para o log do servidor. |
| 21 | Dependências vulneráveis atualizadas | Feito | `npm audit`: 0 vulnerabilidades. Atualizados Next.js 16.5.2→16.5.3, Tailwind 4.3.3→4.3.5, eslint-config-next. |
| 22 | Pacotes sem uso removidos | Feito | Removidos `@supabase/ssr` e `@supabase/supabase-js` (e a pasta `src/lib/supabase`), mais 5 imagens de exemplo do Next.js em `public/`. |
| 23 | Busca por arquivos expostos | Feito | Testados `/.env`, `/.env.local`, `/.git/config`, `/package.json`, `/next.config.ts`, migrações, código fonte, `.next/` e scripts: nenhum é servido. |
| 24 | Histórico do Git varrido atrás de segredo vazado | Feito | `gitleaks` em todos os ramos (`main`, `claude/project-thread-k37nxl`, `claude/gestao-utilizadores`) e nos ficheiros atuais: nenhuma fuga encontrada. |
| 25 | Chaves comprometidas revogadas e trocadas | Nada comprometido; falta 1 limpeza | Nenhuma chave apareceu no Git. A `SUPABASE_SECRET_KEY` (acesso total à BD) está no Vercel e deixa de ser precisa: deve ser apagada do Vercel e rodada no Supabase depois de esta versão estar em produção. A password do papel `h2p360_app` é nova e nunca esteve no Git. |
| 26 | Revisão de segurança completa | Feito | Este documento. Ver também "Encontrado e corrigido" e "Pendente". |
| 27 | Teste das proteções com relatório | Feito | `testes/seguranca-e2e.mjs` (28 testes) e `testes/unit/` (12 testes). Resultados abaixo. |

## Encontrado e corrigido

1. **Erros internos mostrados ao utilizador.** As ações devolviam `error.message` da base de dados. Agora a mensagem é genérica e o detalhe fica só no log.
2. **Pesquisa de ferramentas com filtro montado a partir do texto do utilizador** (`.or(...ilike.%texto%...)`). Agora é SQL parametrizado.
3. **O administrador escolhia e via as passwords dos colaboradores** (campo de texto visível, mínimo de 8 caracteres; 6 no "Primeiro acesso"). Agora o administrador gera um link de uso único e é a pessoa que escolhe a password, com mínimo de 10 caracteres e verificação de fugas.
4. **7 funções SECURITY DEFINER chamáveis pela API pública do Supabase** (aviso do Security Advisor). A lógica passou para a app e as funções são apagadas em `0006`.
5. **Proteção contra passwords vazadas desligada** no Supabase Auth (aviso do Security Advisor). A app faz agora essa verificação ela própria.
6. **Sem cabeçalhos de segurança nem CSP**, e com `X-Powered-By: Next.js`. Corrigido.
7. **Sem bloqueio por tentativas, sem limite de pedidos e sem registo de atividade.** Corrigido.
8. **Pedidos POST sem `Origin` passavam a verificação CSRF do Next.js.** O proxy recusa-os agora.
9. **Funções no Vercel nos EUA e base de dados na Irlanda.** `vercel.json` põe as funções em Dublin (`dub1`), ao lado da BD: mais rápido e os dados não saem da UE.
10. **Ao passar a viatura, o colaborador ficava numa página 404.** Agora volta à lista.

## Pendente (precisa de ação)

1. **Pôr em produção:** já feito em 19/12/2026: `0004` e `0005` aplicadas no Supabase, password do papel `h2p360_app` definida, `DATABASE_URL` (Transaction pooler `aws-1-eu-west-1.pooler.supabase.com`, utilizador `h2p360_app.udurwagwpozbbjmygqwu`, porta 6543) e `APP_URL` no Vercel. Falta: fazer o merge e depois aplicar `0006`.
2. **Apagar `SUPABASE_SECRET_KEY` do Vercel e rodá-la no Supabase** (Project Settings › API keys). Apagar também `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. **Desligar os registos no Supabase Auth** (Authentication › Sign In / Providers › "Allow new users to sign up"), já que deixa de ser usado.
4. **Configurar SMTP** (ex.: Microsoft 365) para "Esqueci-me da password" e alertas por email. Sem SMTP, funciona o link gerado pelo administrador.
5. **Domínio próprio** (ex.: `h2p360.h2p.pt`). Hoje o domínio `*.vercel.app` está atrás da proteção do Vercel (só membros da equipa Vercel entram), por isso os colaboradores precisam do domínio próprio para usar a app.
6. **Servidor próprio:** o nginx (ou outro proxy) tem de definir `X-Real-IP $remote_addr` e substituir o que o cliente mandar, senão os limites por IP podem ser contornados. Postgres com TLS e o papel `h2p360_app` sem ser dono das tabelas.

## Testes

Correr: `npm test` e `npm run build && npm run test:seguranca` (precisa de Postgres local, ver `testes/preparar.sh`).

Resultado em 19/12/2026: **12/12 unitários e 28/28 de ponta a ponta passaram.**

| Teste de ponta a ponta | Resultado |
|---|---|
| Cabeçalhos de segurança presentes (CSP com nonce único por pedido, HSTS, nosniff, DENY) | ✓ |
| Regra de redirecionamento HTTP→HTTPS | ✓ |
| Ficheiros sensíveis não são servidos (10 caminhos) | ✓ |
| Sem sessão: páginas e API protegidas | ✓ |
| Cookie de sessão forjado é rejeitado | ✓ |
| Link de password: password fraca e diferente recusadas | ✓ |
| BD guarda scrypt com sal, nunca a password | ✓ |
| Link de password é de uso único | ✓ |
| Link de password expira | ✓ |
| Password errada e email inexistente dão a mesma mensagem | ✓ |
| Login cria sessão com cookie HttpOnly + SameSite=Lax, guardada como hash | ✓ |
| Password antiga do Supabase (bcrypt) funciona e é convertida para scrypt | ✓ |
| CSRF: POST de outro site, sem Origin ou cross-site → 403 e registado | ✓ |
| CORS restrito em /api | ✓ |
| Rotas de admin trancadas para colaboradores (6 rotas), tentativas registadas | ✓ |
| Colaborador não vê ferramentas/viaturas de outros (IDOR) | ✓ |
| Validação no servidor com o browser contornado (custo negativo, km inválido, 3 casas decimais, data futura) | ✓ |
| XSS: HTML/JS num nome é mostrado como texto e não corre | ✓ |
| Injeção SQL na pesquisa e nos ids não tem efeito | ✓ |
| Funcional: transferir ferramenta, registar km, passar viatura | ✓ |
| Funcional: gerar link em Utilizadores, mudar a própria password | ✓ |
| Bloqueio da conta após 5 passwords erradas (evento crítico) | ✓ |
| Limite de 20 logins por IP em 15 min | ✓ |
| Logout invalida a sessão no servidor (cookie roubado deixa de servir) | ✓ |
| Desativar um colaborador termina logo as sessões dele | ✓ |
| Página Segurança mostra a atividade suspeita | ✓ |
| Erros não mostram detalhes internos | ✓ |
| Sem erros de CSP na consola | ✓ |
