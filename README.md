# H2P360

Plataforma interna da H2Plus Energy para gestão de ferramentas e máquinas, requisições e frota automóvel.

## Estado

**Feito:** login (administrador / colaborador); ferramentas atribuídas a colaboradores com transferências e histórico; frota (viaturas, alertas de revisão/IPO/IUC/seguro, eventos e trocas enviados pelo colaborador).
Próximos: requisições pelo telemóvel (catálogo + texto livre), integração com o Portal H2P.

## Stack

- Next.js 16 (App Router) + Tailwind 4
- Supabase (Postgres + Auth). O SQL em `supabase/migrations/` é Postgres standard, para mais tarde passar para servidor próprio.

## Configurar

```bash
cp .env.example .env.local   # preencher URL e publishable key do Supabase
npm install
npm run dev
```

Variáveis:

| Variável | Para quê |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave pública (publishable) |
| `SUPABASE_SECRET_KEY` | Opcional, só no servidor. Permite ao admin criar acessos com password inicial |

## Acessos

Só entra quem estiver registado em **Colaboradores** com email. Duas formas:

1. O colaborador abre a app, carrega em **Primeiro acesso** e escolhe a password (precisa de confirmar o email).
2. O administrador, na ficha do colaborador, cria o acesso com uma password inicial (precisa de `SUPABASE_SECRET_KEY`).

## Importar ferramentas

`scripts/importar_ferramentas.py <assetListExport.xlsx>` gera o SQL de importação a partir do export Excel.
`scripts/extrair_viaturas.py <ControloViaturas.xlsx>` extrai as viaturas, condutores e km do Excel para JSON (importado com SQL).
