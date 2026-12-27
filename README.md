# H2P360

Plataforma interna da H2Plus Energy para gestão de ferramentas e máquinas, requisições e frota automóvel.

## Estado

**Feito:** login próprio (administrador / colaborador) com as proteções descritas em docs/SEGURANCA.md; ferramentas atribuídas a colaboradores com transferências e histórico; frota (viaturas, alertas de revisão/IPO/IUC/seguro, eventos e trocas enviados pelo colaborador).
Próximos: requisições pelo telemóvel (catálogo + texto livre), integração com o Portal H2P.

## Stack

- Next.js 16 (App Router) + Tailwind 4
- Postgres standard, ligado diretamente com `postgres` (consultas parametrizadas). Hoje no Supabase; para passar para servidor próprio basta mudar `DATABASE_URL`.
- Autenticação própria (sem Supabase Auth): contas, sessões e links de password ficam em tabelas Postgres. Ver [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Configurar

```bash
cp .env.example .env.local   # preencher DATABASE_URL e APP_URL
npm install
npm run dev
```

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Postgres com o papel `h2p360_app` (Supabase: Transaction pooler, porta 6543) |
| `APP_URL` | Endereço público da app (https em produção). Usado nos links enviados por email |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Opcional. Envio de links de password e alertas |
| `ALERTA_EMAIL` | Opcional. Recebe alertas críticos (conta bloqueada, CSRF) |
| `CORS_ORIGENS` | Opcional. Outras origens autorizadas em `/api` |
| `NIFPT_API_KEY` | Opcional. Chave da API do [NIF.PT](https://www.nif.pt/api/) para preencher clientes e fornecedores a partir do NIF (só no servidor) |
| `M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET` | Opcional. Aplicação que cria as pastas das obras no SharePoint; ver [docs/SHAREPOINT.md](docs/SHAREPOINT.md) |

## Base de dados

Migrações em `supabase/migrations/` (Postgres standard), por ordem. `0005` só se aplica no Supabase (copia as contas antigas);
`0006` fecha a API pública do Supabase e aplica-se depois de a nova versão estar em produção.

Num servidor novo: aplicar as migrações, definir a password do papel (`alter role h2p360_app login password '...'`),
criar o primeiro administrador em `colaboradores` e gerar o link para ele definir a password:

```bash
DATABASE_URL=... APP_URL=https://... node scripts/link-password.mjs email@h2p.pt
```

## Acessos

Só entra quem estiver registado em **Colaboradores** com email. A página de login não permite criar conta nem recuperar a password:
um utilizador com perfil **ADMIN**, em **Utilizadores › Gerir**, gera um link de uso único (válido 24 h) e envia-o à pessoa,
tanto no primeiro acesso como para redefinir a password. Com SMTP configurado, a app também envia o link por email.

O administrador nunca escolhe nem vê passwords. Em **Segurança** vê entradas, falhas, bloqueios e sessões ativas.

## Testes

```bash
npm test                 # testes unitários (hash, validação, uploads)
PGHOST=... PGPORT=... PGUSER=postgres npm run build && npm run test:seguranca   # testes de segurança de ponta a ponta (BD local + next start)
```

## Importar dados

`scripts/importar_ferramentas.py <assetListExport.xlsx>` gera o SQL de importação a partir do export Excel.
`scripts/extrair_viaturas.py <ControloViaturas.xlsx>` extrai as viaturas, condutores e km do Excel para JSON (importado com SQL).
