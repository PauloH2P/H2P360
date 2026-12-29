<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Base de dados: Postgres e SQL Server

A app vai passar para SQL Server e já corre nas duas bases de dados (`DATABASE_URL`). Escreva as consultas em SQL do Postgres com `sql` de `@/lib/db`: `src/lib/bd/traduzir.ts` traduz para T-SQL e `npm test` falha se não conhecer alguma coisa.

- `group by` com todas as colunas do select; ids de várias linhas inseridas de uma vez fazem-se com `randomUUID()` (a ordem do `returning` não é garantida).
- O que for mesmo diferente nas duas escreve-se com `porMotor()`.
- Depois de uma migração nova: juntá-la à lista de `scripts/bd-teste-local.sh`, correr `scripts/sqlserver/gerar-schema-prisma.sh` e acertar as vistas e os triggers em `prisma/sqlserver-extra.sql`.
- Testes: `testes/correr.sh` e `MOTOR=sqlserver testes/correr.sh`.
