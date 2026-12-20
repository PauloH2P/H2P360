#!/usr/bin/env node
// Testes de ponta a ponta das compras (encomendas, guias, faturas, fornecedores, artigos, custos).
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 node testes/compras-e2e.mjs
// Precisa da BD de teste com as migrações até à 0013 (scripts/bd-teste-local.sh + testes/semear.sql).
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: "h2p360_teste" });
const SHOTS = process.env.SHOTS;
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
// Obra de teste com 15 000 € de mão de obra
await db`insert into obras (codigo, nome, estado, valor_adjudicado, margem_prevista_pct) values ('IE117', 'Escola Teste', 'em_curso', 100000, 20) on conflict (codigo) do nothing`;
await db`insert into registos_horas (obra_id, colaborador_id, data, tipo, custo)
         select id, '22222222-2222-2222-2222-222222222222', current_date, 'obra', 15000 from obras o
          where codigo = 'IE117' and not exists (select 1 from registos_horas h where h.obra_id = o.id)`;
const prod = await sessao("producao@teste.pt");
const ok = async (p, texto) => p.waitForSelector(`text=${texto}`, { timeout: 8000 });

let encId;
await teste("Produção cria família, fornecedor e artigo", async () => {
  await prod.goto(`${BASE}/familias`);
  const nova = prod.locator("form").last();
  await nova.locator("input[name=codigo]").fill("ELE"); await nova.locator("input[name=nome]").fill("Material elétrico");
  await nova.locator("button").click(); await ok(prod, "Família guardada.");
  await prod.goto(`${BASE}/fornecedores/novo`);
  await prod.fill("#nome", "Fornecedor Teste Lda"); await prod.fill("#nif", "501442601");
  await prod.click("button:has-text('Guardar')"); await ok(prod, "NIF inválido.");
  await prod.fill("#nif", "501442600"); await prod.click("button:has-text('Guardar')"); await ok(prod, "precisa de email");
  await prod.fill("#email", "vendas@fornecedor.pt"); await prod.check("input[value=ELE]");
  await prod.click("button:has-text('Guardar')"); await prod.waitForURL(/\/fornecedores\/[0-9a-f-]{36}$/);
  await prod.goto(`${BASE}/artigos/novo`);
  await prod.fill("#referencia", "CAB-3G2,5"); await prod.fill("#designacao", "Cabo H07V 3G2,5"); await prod.selectOption("#familia_codigo", "ELE");
  await prod.selectOption("#unidade", "m"); await prod.fill("#preco_custo", "0,85");
  await prod.click("button:has-text('Guardar')"); await prod.waitForURL(/\/artigos\/[0-9a-f-]{36}$/);
  const [f] = await db`select count(*)::int n from fornecedor_familias where familia_codigo = 'ELE'`;
  assert(f.n === 1, "família do fornecedor não gravada");
});

await teste("Encomenda: criar, linhas, alerta 0 €, enviar", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  await prod.goto(`${BASE}/encomendas/nova?obra=${o.id}`);
  await prod.selectOption("#fornecedor_id", { label: "Fornecedor Teste Lda" });
  await prod.click("button:has-text('Criar encomenda')"); await prod.waitForURL(/\/encomendas\/[0-9a-f-]{36}$/);
  encId = prod.url().split("/").pop();
  await ok(prod, "ENC 2026/0001");
  await prod.click("button:has-text('Marcar como enviada')"); await ok(prod, "não tem linhas");
  await prod.fill("#descricao", "Caixa de derivação"); await prod.fill("#quantidade", "4");
  await prod.click("button:has-text('Acrescentar linha')"); await ok(prod, "Linha acrescentada.");
  await prod.waitForSelector("text=Encomenda a 0 €");
  await prod.click("button:has-text('Marcar como enviada')"); await ok(prod, "está a 0 €");
  await prod.selectOption("#artigo_id", { label: "CAB-3G2,5 · Cabo H07V 3G2,5" });
  await prod.fill("#quantidade", "100"); await prod.fill("#desconto_pct", "10");
  await prod.click("button:has-text('Acrescentar linha')"); await prod.waitForSelector("text=76,50 €");
  // a linha a 0 € sai
  await prod.locator("tr:has-text('Caixa de derivação') button:has-text('Remover')").click();
  await prod.waitForSelector("text=Caixa de derivação", { state: "detached" });
  await prod.click("button:has-text('Marcar como enviada')"); await prod.waitForSelector("text=Registar guia de entrada");
  const [e] = await db`select estado from encomendas where id = ${encId}`;
  assert(e.estado === "enviada", e.estado);
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/encomenda.png`, fullPage: true });
});

await teste("Guias: parcial → entregue, preço do artigo atualizado", async () => {
  await prod.fill("#numero_guia", "GT-1"); await prod.locator("input[name^=q_]").first().fill("40");
  await prod.click("button:has-text('Registar guia de entrada')"); await ok(prod, "Guia de entrada registada.");
  let [e] = await db`select estado from encomendas where id = ${encId}`;
  assert(e.estado === "parcial", e.estado);
  await prod.reload();
  await prod.fill("#numero_guia", "GT-2"); await prod.click("text=Chegou tudo o que falta");
  await prod.click("button:has-text('Registar guia de entrada')"); await prod.waitForSelector("text=Entregue");
  [e] = await db`select estado from encomendas where id = ${encId}`;
  assert(e.estado === "entregue", e.estado);
  const [a] = await db`select preco_custo::float8 p from artigos where referencia = 'CAB-3G2,5'`;
  assert(a.p === 0.765, `preço ${a.p}`);
});

await teste("Fatura cobre o total → faturada", async () => {
  await prod.fill("#fnumero", "FT 2026/99"); await prod.fill("#fvalor", "76,50");
  await prod.click("button:has-text('Registar fatura')"); await prod.waitForSelector("h1 >> text=Faturada");
  const [e] = await db`select estado from encomendas where id = ${encId}`;
  assert(e.estado === "faturada", e.estado);
});

await teste("Custos por obra: comprometido, mão de obra e margem", async () => {
  await prod.goto(`${BASE}/custos`);
  const linha = prod.locator("tr:has-text('IE117')");
  const t = (await linha.textContent()).replace(/\s/g, " ");
  assert(t.includes("100 000 €") && t.includes("77 €") && t.includes("15 000 €"), t);
  await linha.locator("a").click(); await prod.waitForSelector("text=Comprometido por fornecedor");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/custos-obra.png`, fullPage: true });
  return t.match(/[\d ]+ € \([\d,]+ %\)/)?.[0];
});

await teste("Lista e exportação de encomendas", async () => {
  await prod.goto(`${BASE}/encomendas?estado=todas`);
  await prod.locator("table >> text=ENC 2026/0001").waitFor();
  const r = await prod.request.get(`${BASE}/encomendas/exportar?estado=todas`);
  const csv = await r.text();
  assert(r.status() === 200 && csv.includes("ENC 2026/0001;") && csv.includes("76,50"), csv.slice(0, 200));
  if (SHOTS) {
    await prod.setViewportSize({ width: 390, height: 800 });
    await prod.screenshot({ path: `${SHOTS}/encomendas-telemovel.png`, fullPage: true });
    await prod.setViewportSize({ width: 1280, height: 800 });
  }
});

await teste("Menu PRODUÇÃO mostra Encomendas, Fornecedores e Artigos", async () => {
  await prod.goto(`${BASE}/encomendas`);
  for (const t of ["Fornecedores", "Artigos", "Encomendas"]) assert(await prod.locator(`nav a:has-text('${t}')`).count(), `falta ${t}`);
});

const enc = await sessao("encarregado@teste.pt");
await teste("Encarregado: só as suas encomendas, sem fornecedores nem custos", async () => {
  await enc.goto(`${BASE}/encomendas`);
  await enc.waitForSelector("h1:has-text('As minhas encomendas')");
  assert(!(await enc.locator("text=ENC 2026/0001").count()), "vê a encomenda da Produção");
  const r = await enc.goto(`${BASE}/encomendas/${encId}`);
  assert(r.status() === 404, `ficha da encomenda de outro: ${r.status()}`);
  await enc.goto(`${BASE}/fornecedores`); assert(!enc.url().includes("/fornecedores"), "entrou em fornecedores");
  await enc.goto(`${BASE}/custos`); assert(!enc.url().includes("/custos"), "entrou em custos");
  const ex = await enc.request.get(`${BASE}/encomendas/exportar`, { maxRedirects: 0 });
  assert(ex.status() !== 200 || !(await ex.text()).includes("ENC 2026/0001"), "exportou encomenda de outro");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
