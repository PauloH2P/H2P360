#!/usr/bin/env node
// Testes de ponta a ponta das pessoas e documentos (migração 0014): lista única de trabalhadores, H2P como empresa própria,
// trabalhadores dos subempreiteiros, atribuição a obras, documentos em três tabelas e tipos obrigatórios.
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 node testes/pessoas-e2e.mjs (depois de testes/preparar.sh)
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: "h2p360_teste" });
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: "postgres://h2p360_app:teste_local@localhost:5433/h2p360_teste", APP_URL: BASE },
}).toString().trim();
const PW = "cavalo bateria agrafo correto";

const browser = await pw.chromium.launch();
async function sessao(email) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(link(email));
  await p.fill("#password", PW); await p.fill("#confirmar", PW); await p.click("button");
  await p.waitForURL(/aviso=password|\/login/);
  if (/\/login/.test(p.url())) {
    await p.fill("#email", email); await p.fill("#password", PW); await p.click("button");
    await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  return p;
}
await db`truncate limites_pedidos`.catch(() => {});
const ok = async (p, texto) => p.waitForSelector(`text=${texto}`, { timeout: 8000 }).catch(() => { throw new Error(`não apareceu "${texto}"`); });
const [sub] = await db`insert into empresas (nome, nif, e_subempreiteiro, custo_hora) values ('Sub Teste Lda', '501442600', true, 20) returning id`;
const [obra] = await db`insert into obras (codigo, nome, estado) values ('IE200', 'Obra Pessoas', 'em_curso') returning id`;
const prod = await sessao("producao@teste.pt");
let trabId;

await teste("Colaboradores existentes ficam na H2P (empresa própria)", async () => {
  const [r] = await db`select count(*)::int n, count(*) filter (where e.e_propria)::int h2p from colaboradores c join empresas e on e.id = c.empresa_id`;
  assert(r.n === r.h2p && r.n >= 6, `${r.h2p}/${r.n} na H2P`);
});

await teste("Produção junta um trabalhador ao subempreiteiro", async () => {
  await prod.goto(`${BASE}/empresas/${sub.id}`);
  const f = prod.locator("form:has(button:has-text('Adicionar trabalhador'))");
  await f.locator("input[name=nome]").fill("Joaquim Sub"); await f.locator("input[name=custo_hora]").fill("");
  await f.locator("button").click();
  await prod.waitForURL(/\/colaboradores\/[0-9a-f-]{36}$/);
  trabId = prod.url().split("/").pop();
  const [c] = await db`select empresa_id, perfil_codigo from colaboradores where id = ${trabId}`;
  assert(c.empresa_id === sub.id && c.perfil_codigo === "COLABORADOR", "empresa ou perfil errado");
  await ok(prod, "Sub Teste Lda");
});

await teste("Produção não abre a ficha de um colaborador da H2P", async () => {
  const r = await prod.goto(`${BASE}/colaboradores/22222222-2222-2222-2222-222222222222`);
  assert(r.status() === 404, `estado ${r.status()}`);
});

await teste("Só entra na obra quem é da H2P ou de um subempreiteiro da obra", async () => {
  await prod.goto(`${BASE}/obras/${obra.id}`);
  const opcoes = await prod.locator("#ot-pessoa option").allTextContents();
  assert(!opcoes.includes("Joaquim Sub"), "trabalhador do sub disponível antes de o sub estar na obra");
  const erro = await db`insert into obra_trabalhadores (obra_id, colaborador_id) values (${obra.id}, ${trabId})`.catch((e) => e.message);
  assert(String(erro).includes("não está atribuído"), "a BD aceitou");
  await db`insert into obra_empresas (obra_id, empresa_id) values (${obra.id}, ${sub.id})`;
  await prod.goto(`${BASE}/obras/${obra.id}`);
  await prod.selectOption("#ot-pessoa", trabId); await prod.fill("#f-funcao", "Chefe de equipa");
  await prod.click("button:has-text('Atribuir à obra')"); await ok(prod, "Trabalhador atribuído à obra.");
  await prod.waitForSelector("td:has-text('Joaquim Sub')");
  await prod.selectOption("#ot-pessoa", "22222222-2222-2222-2222-222222222222");
  await prod.click("button:has-text('Atribuir à obra')"); await prod.waitForSelector("td:has-text('Colab Teste')");
  const [n] = await db`select count(*)::int n from obra_trabalhadores where obra_id = ${obra.id}`;
  assert(n.n === 2, `${n.n} na obra`);
});

await teste("Ficha do trabalhador mostra a obra", async () => {
  await prod.goto(`${BASE}/colaboradores/${trabId}`);
  await ok(prod, "IE200"); await ok(prod, "Chefe de equipa");
});

await teste("Horas do trabalhador do subempreiteiro usam o valor/hora da empresa", async () => {
  await prod.goto(`${BASE}/horas?obra=${obra.id}`);
  const ontem = new Date(Date.now() - 86400000); while ([0, 6].includes(ontem.getDay())) ontem.setDate(ontem.getDate() - 1);
  await prod.fill("#h-data", ontem.toISOString().slice(0, 10));
  await prod.selectOption("#h-pessoa", trabId); await prod.selectOption("#h-obra", obra.id);
  await prod.fill("#h-h_normal", "8");
  await prod.click("button:has-text('Registar horas')"); await ok(prod, "Horas registadas");
  const [r] = await db`select custo::float8 c, custo_hora::float8 h from registos_horas where colaborador_id = ${trabId}`;
  assert(r && r.h === 20 && r.c === 160, `custo ${r?.c} / ${r?.h}`);
});

await teste("Tipo obrigatório novo aparece em falta e some com o documento", async () => {
  await prod.goto(`${BASE}/tipos-documento`);
  const f = prod.locator("form:has(button:has-text('Criar'))");
  await f.locator("input[name=codigo]").fill("cartao_obra"); await f.locator("input[name=nome]").fill("Cartão de acesso à obra");
  await f.locator("select[name=aplica_a]").selectOption("trabalhador"); await f.locator("input[name=dias_aviso]").fill("10");
  await f.locator("input[name=obrigatorio]").check();
  await f.locator("button").click();
  await ok(prod, "Tipo de documento criado.").catch(async () => { throw new Error(`sem confirmação: ${(await f.textContent()).slice(-120)}`); });
  await prod.goto(`${BASE}/colaboradores/${trabId}`);
  await ok(prod, "Cartão de acesso à obra");
  assert(await prod.locator("text=Em falta ou expirados").count() === 1, "não mostra em falta");
  await prod.selectOption("#d-tipo", "cartao_obra");
  const validade = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await prod.fill("#f-data_validade", validade);
  await prod.click("button:has-text('Registar documento')"); await ok(prod, "Documento registado.");
  await prod.reload();
  const falta = await prod.locator("p:has-text('Em falta ou expirados')").textContent().catch(() => "");
  assert(!String(falta).includes("Cartão de acesso"), "continua em falta");
  await ok(prod, "A expirar");  // 5 dias < 10 de aviso
  const [d] = await db`select count(*)::int n from documentos_trabalhador where colaborador_id = ${trabId}`;
  assert(d.n === 1, "não gravou em documentos_trabalhador");
});

await teste("Documento do subempreiteiro vai para documentos_subempreiteiro", async () => {
  await prod.goto(`${BASE}/empresas/${sub.id}`);
  await prod.selectOption("#d-dono", `subempreiteiro:${sub.id}`);
  await prod.selectOption("#d-tipo", "seguro_at");
  await prod.fill("#f-data_validade", new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10));
  await prod.click("button:has-text('Registar documento')"); await ok(prod, "Documento registado.");
  const [d] = await db`select count(*)::int n from documentos_subempreiteiro where empresa_id = ${sub.id}`;
  assert(d.n === 1, "não gravou");
});

await teste("Retirar o subempreiteiro da obra retira os seus trabalhadores", async () => {
  await prod.goto(`${BASE}/obras/${obra.id}`);
  await prod.locator("div.cartao:has(h2:has-text('Subempreiteiros na obra')) tr:has-text('Sub Teste Lda') button:has-text('Retirar')").click();
  await prod.waitForSelector("div.cartao:has(h2:has-text('Subempreiteiros na obra')) td:has-text('Sub Teste Lda')", { state: "detached" });
  const r = await db`select colaborador_id from obra_trabalhadores where obra_id = ${obra.id}`;
  assert(r.length === 1 && r[0].colaborador_id === "22222222-2222-2222-2222-222222222222", `${r.length} na obra`);
});

await teste("Admin vê a lista única de trabalhadores com a empresa", async () => {
  const adm = await sessao("admin@teste.pt");
  await adm.goto(`${BASE}/colaboradores`);
  await ok(adm, "Joaquim Sub"); await ok(adm, "Colab Teste");
  await adm.goto(`${BASE}/colaboradores?empresa=${sub.id}`);
  assert(await adm.locator("text=Colab Teste").count() === 0, "filtro por empresa não funciona");
});

await browser.close();
await db.end();
console.log(falhas ? `\n${falhas} teste(s) falharam` : "\nTodos os testes passaram");
process.exit(falhas ? 1 : 0);
