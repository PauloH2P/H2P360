#!/usr/bin/env node
// Testes do menu FINANCEIRO (migração 0029): autos de medição por artigo, faturas de venda do TOConline, compras, carteira, centros de custo e análise.
// Uso: testes/correr.sh financeiro
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";
import escrever from "write-excel-file/node";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const BD = process.env.BD ?? "h2p360_teste";
const SHOTS = process.env.SHOTS;
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: BD });
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/financeiro-e2e.mjs:\d+/g) || []).join(",")); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: `postgres://h2p360_app:teste_local@localhost:${process.env.PGPORT ?? 5433}/${BD}`, APP_URL: BASE },
}).toString().trim();
const PW = "cavalo bateria agrafo correto";
const browser = await pw.chromium.launch();
async function sessao(email) {
  const p = await (await browser.newContext()).newPage();
  p.setDefaultTimeout(10000);
  await p.goto(link(email));
  await p.fill("#password", PW); await p.fill("#confirmar", PW); await p.click("button:has-text('Guardar password')");
  await p.waitForURL(/aviso=password|\/login/);
  if (/\/login/.test(p.url())) {
    await p.fill("#email", email); await p.fill("#password", PW); await p.click("button:has-text('Entrar')");
    await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  return p;
}
const ok = (p, t) => p.waitForSelector(`text=${t}`);
const abrir = (p, t) => p.locator(`details:has(> summary:has-text("${t}"))`).first().evaluate((e) => { e.open = true; });
const foto = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };

const limpo = async (l) => (await l.textContent()).replace(/\s/g, " ").replace(/(\d)[ .](?=\d{3})/g, "$1");
const excel = async (folhas) => ({ name: "teste.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: await (await escrever(folhas.map(({ nome, linhas }) => ({ sheet: nome, data: linhas.map((l) => l.map((v) => (v === null ? null : v instanceof Date ? { value: v, type: Date, format: "dd/mm/yyyy" } : { value: v }))) })))).toBuffer() });
const dia = (d) => new Date(`${d}T00:00:00Z`);

const [cli] = await db`insert into empresas (nome, nif, e_cliente) values ('Cliente Teste SA', '501442600', true) returning id`;
const [o] = await db`insert into obras (codigo, nome, estado, cliente_id) values ('IE300', 'Obra Financeiro', 'em_curso', ${cli.id}) returning id`;
const prod = await sessao("producao@teste.pt"), admin = await sessao("admin@teste.pt"), colab = await sessao("colab@teste.pt");
let auto3;

await teste("Contrato: importar o Excel dos autos, com os autos já feitos", async () => {
  const f = await excel([{ nome: "Autos", linhas: [
    ["Obra Financeiro"], [null, null, null, null, null, "Mês", dia("2026-10-01"), dia("2026-11-01")], [null, null, null, null, null, "Data", dia("2026-10-31"), dia("2026-11-30")],
    ["Pos.", "Designação", "Uc", "Qt. Contrato", "Preço", null, "Auto nº1", "Auto nº2"], [null, null, null, null, "Valor Unit."],
    ["1", "Iluminação"], ["1.1", "Luminária", "un", 100, 10, null, 50, 20], ["1.2", "Cabo", "m", 200, 1.5, null, null, 40], ["2", "Quadros"], ["2.1", "Quadro geral", "un", 1, 5000]] }]);
  await prod.goto(`${BASE}/faturacao/contrato/${o.id}`);
  await prod.setInputFiles("#ficheiro", f); await prod.check("input[name=aprovados]"); await prod.click("button:text-is('Importar')");
  await ok(prod, "3 artigos");
  const t = await limpo(prod.locator("tfoot")); assert(t.includes("6300,00"), t);
  const r = await db`select numero, valor_enviado::float8 as v, valor_aprovado::float8 as a from autos where obra_id = ${o.id} order by numero`;
  assert(JSON.stringify(r) === JSON.stringify([{ numero: 1, v: 500, a: 500 }, { numero: 2, v: 260, a: null }]), JSON.stringify(r));
  await foto(prod, "contrato");
});

await teste("Auto por artigos: quantidades do mês, acumulado, saldo e excesso; o valor é a soma", async () => {
  await prod.goto(`${BASE}/faturacao?ver=autos&ano=2026&obra=${o.id}`); await abrir(prod, "Registar auto");
  await prod.fill("#n-novo", "3"); await prod.fill("#m-novo", "2026-12"); await prod.click("button:has-text('Registar auto')");
  await prod.waitForURL(/\/faturacao\/autos\/[0-9a-f-]{36}$/); auto3 = prod.url().split("/").pop();
  const linha = (t) => prod.locator(`tr:has-text('${t}')`);
  await linha("Luminária").locator("input").fill("40"); assert((await limpo(linha("Luminária"))).includes("acima do contrato"), "excesso");
  await linha("Luminária").locator("button").click(); assert(await linha("Luminária").locator("input").inputValue() === "30", "tudo o que falta");
  await linha("Cabo").locator("input").fill("abc"); assert(await prod.locator("button:has-text('Guardar quantidades')").isDisabled(), "texto inválido");
  await linha("Cabo").locator("input").fill("10,5"); await prod.click("button:has-text('Guardar quantidades')"); await ok(prod, "Quantidades guardadas.");
  const t = await limpo(prod.locator("dl").first()); for (const v of ["6300,00", "760,00", "315,75", "1075,75", "5224,25"]) assert(t.includes(v), `${v}: ${t}`);
  await prod.selectOption("select[aria-label='Mostrar']", "auto"); assert(!(await prod.locator("tbody").textContent()).includes("Quadro") && (await prod.locator("tbody").textContent()).includes("Iluminação"), "filtro com título");
  await prod.selectOption("select[aria-label='Mostrar']", "");
  await foto(prod, "auto");
  const [a] = await db`select valor_enviado::float8 as v from autos where id = ${auto3}`; assert(a.v === 315.75, a.v);
});

await teste("PDF do auto para o cliente: anterior, este auto, acumulado e saldo", async () => {
  await prod.goto(`${BASE}/faturacao/autos/${auto3}/imprimir`);
  const t = await limpo(prod.locator("article"));
  for (const v of ["Auto de medição n.º 3", "IE300 - Obra Financeiro", "Cliente Teste SA", "VALOR DESTE AUTO315,75", "Quadro geral", "Valores sem IVA"]) assert(t.includes(v), `${v}: ${t.slice(0, 600)}`);
  if (SHOTS) await prod.pdf({ path: `${SHOTS}/auto.pdf`, preferCSSPageSize: true, printBackground: true });
  await prod.click("text=Só os artigos medidos"); await prod.waitForURL(/medidos/); await prod.waitForSelector("text=Todos os artigos");
  assert(!(await prod.locator("article").textContent()).includes("Quadro geral"), "artigo por medir");
});

await teste("Auto aprovado fecha as quantidades; o contrato medido não se importa de novo", async () => {
  await prod.goto(`${BASE}/faturacao/autos/${auto3}`); await abrir(prod, "Envio, aprovação");
  await prod.fill(`#a-${auto3}`, "315,75"); await prod.fill(`#da-${auto3}`, "2026-12-20"); await prod.click("button:has-text('Guardar auto')"); await ok(prod, "as quantidades estão fechadas");
  assert(!(await prod.locator("button:has-text('Guardar quantidades')").count()), "continua editável");
  await prod.goto(`${BASE}/faturacao/contrato/${o.id}`); 
  await prod.setInputFiles("#ficheiro", await excel([{ nome: "Folha", linhas: [["Pos.", "Designação", "Un", "Qt", "Preço"], ["1", "Outro", "un", 1, 1]] }]));
  await prod.click("button:text-is('Importar')"); await prod.waitForSelector("form [role=alert]");
  const [n] = await db`select count(*)::int as n from contrato_linhas where obra_id = ${o.id}`; assert(n.n === 5, n.n);
});

await teste("TOConline: lê todas as páginas, liga a fatura ao auto e a obra pela referência; repetir não duplica", async () => {
  await db`update autos set valor_aprovado = 260, data_aprovacao = '2026-11-30' where obra_id = ${o.id} and numero = 2`;
  for (const [k, v] of [["oauth_url", "http://localhost:4012/oauth"], ["api_url", "http://localhost:4012"], ["client_id", "cliente-teste"], ["client_secret", "segredo-toc"]]) {
    await admin.goto(`${BASE}/configuracoes`); const f = admin.locator(`form:has(#c-toconline_${k})`);
    await admin.fill(`#c-toconline_${k}`, v); await f.locator("button").first().click(); await f.locator("[role=status], .text-positive").first().waitFor();
  }
  for (let i = 0; i < 2; i++) {
    await prod.goto(`${BASE}/faturacao`); await prod.click("button:has-text('Atualizar do TOConline')"); await ok(prod, "5 faturas e notas lidas");
    assert((await prod.locator("[role=status]").textContent()).includes("IE999"), "obra desconhecida");
  }
  const r = await db`select numero, total_liquido::float8 as v, obra_id is not null as obra from faturas_venda order by toconline_id`;
  assert(r.length === 5 && r[2].v === -50 && r.filter((f) => f.obra).length === 3, JSON.stringify(r));
  await prod.goto(`${BASE}/faturacao?ver=autos&ano=2026&obra=${o.id}`);
  assert((await limpo(prod.locator("tr:has(a:text-is('n.º 2'))"))).includes("FT 2026/2260,00"), "auto 2 sem fatura");
  assert((await limpo(prod.locator("tr:has(a:text-is('n.º 3'))"))).includes("Sem fatura"), "auto 3 com fatura"); await foto(prod, "autos");
});

await teste("Carteira por mês e faturas sem obra: indicar a obra à mão fica depois de atualizar", async () => {
  await prod.goto(`${BASE}/faturacao?ver=faturas&sem_obra=1`); const l = prod.locator("tr:has-text('FT 2026/3')");
  await l.locator("summary").click(); await l.locator("select").selectOption(o.id); await l.locator("button").click(); await l.waitFor({ state: "detached" });
  await prod.click("button:has-text('Atualizar do TOConline')"); await ok(prod, "5 faturas e notas lidas");
  await prod.goto(`${BASE}/faturacao?ano=2026`); const t = await limpo(prod.locator("tbody tr:has-text('IE300')"));
  for (const v of ["Cliente Teste SA", "500", "210", "1000", "1710"]) assert(t.includes(v), `${v}: ${t}`);
  assert((await limpo(prod.locator("tbody tr:has-text('Sem obra')"))).includes("70"), "sem obra"); await foto(prod, "carteira");
  await prod.goto(`${BASE}/faturacao?ver=faturas&ano=2026`); await foto(prod, "faturas");
});

await teste("Centros de custo: estrutura por obra e percentagem", async () => {
  const cab = ["Cod. Centro de custo", "Cod. Conta", "Data", "Doc. Comercial", "Doc", "Débito", "Movimento", "Nome do terceiro", "NIF do terceiro"];
  const f = await excel([{ nome: "Dados", linhas: [cab, ["EST_Estrutura", "62", dia("2026-11-10"), null, null, 171, 171, null, null], ["IE300", "72", dia("2026-12-10"), "FT 2026/3", "FT", 0, -1000, "Cliente Teste SA", "501442600"]] }]);
  await admin.goto(`${BASE}/analise?ano=2026`); await abrir(admin, "Importar centros"); await admin.setInputFiles("#ficheiro", f); await admin.click("button:text-is('Importar')"); await ok(admin, "Estrutura: 171,00");
  // Até novembro: 171 ÷ (500 + 260 − 50) = 24,08 %. IE300 faturou 1710 no ano.
  await prod.goto(`${BASE}/analise?ano=2026`); const t = await limpo(prod.locator("tbody tr:has-text('IE300')"));
  for (const v of ["315,75", "1710,00", "411,8", "24,1"]) assert(t.includes(v), `${v}: ${t}`);
  await foto(prod, "analise");
  await prod.goto(`${BASE}/analise?vista=periodo&ano=2026`); assert((await limpo(prod.locator("tbody tr:has-text('novembro')"))).includes("210,00"), "novembro"); await foto(prod, "analise-meses");
});

await teste("Compras: encomenda, fatura e seco por obra, por mês e por ano", async () => {
  await db`insert into familias (codigo, nome) values ('CAB', 'Cabos') on conflict do nothing`;
  await db`insert into compras_historico (linha, obra_id, familia_codigo, seco, data) values (9001, ${o.id}, 'CAB', 123, '2026-05-10')`;
  await prod.goto(`${BASE}/compras?ano=2026`); assert((await limpo(prod.locator("tbody tr:has-text('IE300')").first())).includes("123,00"), "resumo"); await foto(prod, "compras");
  await prod.goto(`${BASE}/compras?ver=secos&ano=2026`); assert((await limpo(prod.locator("tbody tr:has-text('IE300')"))).includes("123"), "secos por mês");
  await prod.goto(`${BASE}/compras?ver=secos&ano=todos`); assert((await limpo(prod.locator("thead"))).includes("2026"), "por ano");
});

await teste("O colaborador não entra no FINANCEIRO", async () => {
  for (const u of ["faturacao", "analise", "compras", `faturacao/autos/${auto3}`, `faturacao/autos/${auto3}/imprimir`, `faturacao/contrato/${o.id}`]) {
    await colab.goto(`${BASE}/${u}`); assert(!colab.url().endsWith(u), u);
  }
});

await browser.close();
await db.end();
process.exit(falhas ? 1 : 0);
