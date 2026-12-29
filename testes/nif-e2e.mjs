#!/usr/bin/env node
// Teste de ponta a ponta da pesquisa NIF.PT nos formulários de empresas (clientes) e fornecedores.
// Usa um NIF já na cache (nif_cache), por isso não chama o NIF.PT nem gasta créditos.
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 node testes/nif-e2e.mjs
//   (depois de testes/preparar.sh e com a app a correr com NIFPT_API_KEY definida, pode ser falsa)
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: process.env.BD ?? "h2p360_teste" });
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: `postgres://h2p360_app:teste_local@localhost:${process.env.PGPORT ?? 5433}/${process.env.BD ?? "h2p360_teste"}`, APP_URL: BASE },
}).toString().trim();
const PW = "cavalo bateria agrafo correto";

const browser = await pw.chromium.launch();
async function sessao(email) {
  const p = await (await browser.newContext()).newPage();
  await p.goto(link(email));
  await p.fill("#password", PW); await p.fill("#confirmar", PW); await p.click("button:has-text('Guardar password')");
  await p.waitForURL(/aviso=password|\/login/);
  if (/\/login/.test(p.url())) {
    await p.fill("#email", email); await p.fill("#password", PW); await p.click("button:has-text('Entrar')");
    await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  return p;
}
await db`truncate limites_pedidos`.catch(() => {});
const NIF = "509442013";
const dados = { nif: NIF, nome: "Empresa NIF Teste, Lda", morada: "Rua das Flores, 10", codigo_postal: "4000-123", localidade: "Porto",
  email: "geral@nifteste.pt", telefone: "912 345 678", cae: "41200", atividade: "Construção", ativa: true };
await db`insert into nif_cache (nif, dados) values (${NIF}, ${db.json(dados)}) on conflict (nif) do update set dados = excluded.dados, consultado_em = now()`;

const adm = await sessao("admin@teste.pt");

await teste("nova empresa: preenche os campos a partir do NIF", async () => {
  await adm.goto(`${BASE}/empresas/nova`);
  await adm.fill("[name=nif]", NIF);
  await adm.click("text=Procurar no NIF.PT");
  await adm.waitForSelector("text=Preenchidos", { timeout: 8000 });
  for (const [k, v] of [["nome", dados.nome], ["morada", dados.morada], ["codigo_postal", "4000-123"], ["localidade", "Porto"], ["telefone", "912 345 678"]]) {
    const atual = await adm.inputValue(`[name=${k}]`);
    assert(atual === v, `${k} = "${atual}"`);
  }
});

await teste("fornecedor: telemóvel vai para o campo Telemóvel e não substitui o nome já escrito", async () => {
  await adm.goto(`${BASE}/fornecedores/novo`);
  await adm.fill("[name=nome]", "Nome Meu");
  await adm.fill("[name=nif]", NIF);
  await adm.click("text=Procurar no NIF.PT");
  await adm.waitForSelector("text=Substituir também", { timeout: 8000 });
  assert(await adm.inputValue("[name=nome]") === "Nome Meu", "nome foi substituído");
  assert(await adm.inputValue("[name=telemovel]") === "912 345 678", "telemóvel vazio");
  assert(await adm.inputValue("[name=telefone]") === "", "telefone preenchido");
  await adm.click("text=Substituir também");
  assert(await adm.inputValue("[name=nome]") === dados.nome, "nome não substituído");
});

await teste("NIF inválido não chega ao servidor do NIF.PT", async () => {
  await adm.goto(`${BASE}/empresas/nova`);
  await adm.fill("[name=nif]", "123456780");
  await adm.click("text=Procurar no NIF.PT");
  await adm.waitForSelector("text=NIF inválido", { timeout: 8000 });
});

await teste("colaborador sem permissão não pode pesquisar", async () => {
  // A ação de servidor recusa: o COLABORADOR não vê as páginas de empresas nem de fornecedores.
  const p = await sessao("colab@teste.pt");
  await p.goto(`${BASE}/empresas/nova`);
  assert(!(await p.locator("text=Procurar no NIF.PT").count()), "botão visível ao colaborador");
});

await browser.close();
await db.end();
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo ok");
process.exit(falhas ? 1 : 0);
