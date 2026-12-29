#!/usr/bin/env node
// Novo documento num só passo (cabeçalho + linhas + totais), Importar linhas XLS e zona para largar ficheiros.
// Corre depois de compras-e2e.mjs (usa a obra IE117, o "Fornecedor Teste Lda" e o artigo CAB-3G2,5).
// A leitura de PDF usa uma API do Claude simulada: arrancar a app com ANTHROPIC_API_KEY=... ANTHROPIC_BASE_URL=http://localhost:4010
// e correr testes/mock-claude.mjs. Sem isso, o teste da leitura de PDF é saltado.
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 [MOCK=http://localhost:4010] node testes/novo-documento-e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import postgres from "postgres";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const MOCK = process.env.MOCK;
const SHOTS = process.env.SHOTS;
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
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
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
const prod = await sessao("producao@teste.pt");
const ok = async (p, texto) => p.waitForSelector(`text=${texto}`, { timeout: 15000 });
const L = (campo, n) => `[aria-label='${campo} da linha ${n}']`;
const novo = async () => {
  await prod.goto(`${BASE}/documentos-emitidos/novo`);
  await prod.selectOption("#tipo_documento_id", { label: "ENC · Nota de encomenda" });
};

await teste("Não grava sem linhas nem sem fornecedor válido", async () => {
  await novo();
  await prod.fill("#fornecedor", "Fornecedor Teste Lda"); await prod.fill("#obra", "IE117 · Escola Teste");
  await prod.click("button:has-text('Guardar documento')"); await ok(prod, "pelo menos uma linha");
  await prod.fill("#fornecedor", "Fornecedor que não existe");
  await ok(prod, "Escolha uma opção da lista.");
});

let encId;
await teste("Cabeçalho + linhas num só passo: artigo pela referência, totais e resumo do IVA", async () => {
  await novo();
  await prod.fill("#fornecedor", "Fornecedor Teste Lda"); await prod.fill("#obra", "IE117 · Escola Teste");
  await prod.fill(L("Referência", 1), "CAB-3G2,5");
  assert((await prod.inputValue(L("Designação", 1))) === "Cabo H07V 3G2,5", "não preencheu a designação do artigo");
  await prod.fill(L("Quantidade", 1), "10"); await prod.fill(L("Preço unitário", 1), "2,50"); await prod.fill(L("Desconto", 1), "10");
  await prod.click("button:has-text('+ Adicionar linha')");
  await prod.fill(L("Designação", 2), "Transporte"); await prod.fill(L("Quantidade", 2), "1"); await prod.fill(L("Preço unitário", 2), "20"); await prod.fill(L("IVA", 2), "6");
  await prod.click("button:has-text('+ Adicionar linha')"); await prod.click("[aria-label='Remover linha 3']");
  // 10 × 2,50 − 10 % = 22,50 (IVA 5,18) + 20,00 (IVA 1,20) → base 42,50, descontos 2,50, IVA 6,38, total 48,88
  await ok(prod, "48,88"); await ok(prod, "6,38");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/novo-documento.png`, fullPage: true });
  await prod.click("button:has-text('Guardar documento')"); await prod.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/);
  encId = prod.url().split("/").pop();
  const ls = await db`select designacao, artigo_id, unidade, total_liquido::float8 as t, iva_pct::float8 as iva from documentos_linhas where documento_id = ${encId} order by ordem`;
  assert(ls.length === 2, `${ls.length} linhas`);
  assert(ls[0].artigo_id && ls[0].t === 22.5 && ls[1].iva === 6, JSON.stringify(ls));
  const [d] = await db`select criado_por, responsavel_id, numero from documentos where id = ${encId}`;
  assert(d.criado_por && d.responsavel_id && d.numero > 0, "número/utilizador não registados");
  await ok(prod, "Resumo do IVA"); await ok(prod, "48,88");
  return `n.º ${d.numero}`;
});

await teste("Importar linhas XLS no novo documento (CSV)", async () => {
  await novo();
  const f = "/tmp/linhas-teste.csv";
  writeFileSync(f, "Referência;Designação;Quantidade;Unidade;Preço unitário\nCAB-3G2,5;Cabo;50;m;1,20\n;Tubo VD 20;30;m;0,80\n");
  await prod.click("button:has-text('Importar linhas XLS')");
  await prod.setInputFiles("#xls-ficheiro", f); await prod.fill("#xls-iva", "13");
  await prod.click("button:has-text('Importar'):not(:has-text('XLS'))"); await ok(prod, "2 linha(s) importada(s).");
  assert((await prod.inputValue(L("Designação", 1))) === "Cabo", "linha 1");
  assert((await prod.inputValue(L("IVA", 2))) === "13", "IVA aplicado");
});

await teste("Largar um Excel: lê as colunas sem chamar o Claude", async () => {
  await novo();
  const dt = await prod.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["Designação;Quantidade;Preço\nParafusos;200;0,05\n"], "lista.csv", { type: "text/csv" }));
    return d;
  });
  await prod.dispatchEvent("text=Largue aqui a proposta", "drop", { dataTransfer: dt });
  await ok(prod, "Lido do Excel: 1 linha(s)");
  assert((await prod.inputValue(L("Designação", 1))) === "Parafusos", "não preencheu");
});

await teste("Largar um PDF: o Claude preenche fornecedor, obra, observações e linhas para rever", async () => {
  if (!MOCK) return "saltado: sem API simulada";
  await novo();
  await prod.setInputFiles("input[aria-label='Ficheiro a ler']", { name: "proposta.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% teste\n") });
  await ok(prod, "Lido pelo Claude: 2 linha(s)");
  assert((await prod.inputValue("#fornecedor")) === "Fornecedor Teste Lda", "fornecedor não encontrado pelo nome");
  assert((await prod.inputValue("#obra")) === "IE117 · Escola Teste", "obra não encontrada pelo código");
  assert((await prod.inputValue("#observacoes")).includes("PROP 2026/77"), "observações");
  assert((await prod.inputValue(L("Unidade", 2))) === "m", "unidade normalizada");
  await ok(prod, "Página 2 com pouca qualidade.");
  // 100 × 2 − 10 % = 180 + 10 × 11 = 110 → 290: bate com o total lido, sem aviso de diferença
  assert(!(await prod.locator("text=não bate com a soma").count()), "aviso de diferença indevido");
  await prod.fill(L("Quantidade", 2), "9"); await ok(prod, "não bate com a soma das linhas");
  const r = await (await fetch(`${MOCK}/ultimo`)).json();
  assert(r.body.model === "claude-opus-5-5" && r.body.messages[0].content[0].type === "document", "pedido à API");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/leitura-pdf.png`, fullPage: true });
  await prod.click("button:has-text('Guardar documento')"); await prod.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/);
  const id = prod.url().split("/").pop();
  const [n] = await db`select count(*)::int as n from documentos_linhas where documento_id = ${id}`;
  assert(n.n === 2, "linhas gravadas");
});

await teste("Ficheiro com extensão falsa é recusado", async () => {
  await novo();
  await prod.setInputFiles("input[aria-label='Ficheiro a ler']", { name: "virus.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ nada disto é PDF") });
  await ok(prod, "Formato não suportado");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
