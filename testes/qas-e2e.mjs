#!/usr/bin/env node
// Testes do menu QAS: férias, formações, troca de viatura na lista e voltar às Empresas.
// Uso: testes/correr.sh qas
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const BD = process.env.BD ?? "h2p360_teste";
const SHOTS = process.env.SHOTS;
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: BD });
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/qas-e2e.mjs:\d+/g) || []).join(",")); }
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
const foto = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };

const COLAB = "22222222-2222-2222-2222-222222222222";
const [sub] = await db`insert into empresas (nome, nif, e_subempreiteiro) values ('Volt Norte, Lda', '501442600', true) returning id`;
const [lucas] = await db`insert into colaboradores (nome, empresa_id, perfil, perfil_codigo) values ('Lucas Metzner', ${sub.id}, 'colaborador', 'COLABORADOR') returning id`;
const [h2p] = await db`select id from empresas where e_propria`;
const prod = await sessao("producao@teste.pt"), adm = await sessao("admin@teste.pt");
const abrir = async (p, t) => p.click(`summary:has-text('${t}')`);

await teste("Submenus Férias e Formações em QAS", async () => {
  await prod.goto(`${BASE}/empresas`); await prod.click("nav a:text-is('Férias')"); await prod.waitForURL(/\/ferias/);
  await prod.click("nav a:text-is('Formações')"); await prod.waitForURL(/\/formacoes/);
});

await teste("Férias: escolher empresas, marcar a vários, dias úteis, sobreposição e calendário da pessoa", async () => {
  await prod.goto(`${BASE}/ferias?ano=2027`); assert(await prod.locator("[data-pessoa='Lucas Metzner']").count() === 0, "começa só pela H2P");
  await prod.check("label:has-text('Volt Norte') input"); await prod.click("button:text-is('Ver')"); await prod.locator("[data-pessoa='Lucas Metzner']").waitFor();
  await abrir(prod, "Marcar férias"); await prod.check("label:has-text('Colab Teste') input >> nth=-1"); await prod.check("input[aria-label='Todos de Volt Norte, Lda']");
  await ok(prod, "(2 escolhidos)"); await prod.fill("#data_inicio", "2027-08-02"); await prod.fill("#data_fim", "2027-08-20");
  await prod.click("button:text-is('Marcar férias')"); await ok(prod, "Férias marcadas a 2 trabalhadores: 15 dias úteis.");
  await prod.locator("[data-pessoa='Colab Teste'] [role=img]").waitFor(); await foto(prod, "ferias");
  await prod.check("input[aria-label='Todos de H2P']"); await prod.fill("#data_inicio", "2027-08-20"); await prod.fill("#data_fim", "2027-08-24");
  await prod.click("button:text-is('Marcar férias')"); await ok(prod, "Colab Teste já tem férias de 02/08/2027 a 20/08/2027. Nada foi marcado.");
  assert((await db`select count(*)::int n from ferias`)[0].n === 2, "gravou parte");
  await prod.click("[data-pessoa='Lucas Metzner'] a"); await prod.waitForSelector("h2:has-text('Lucas Metzner, 2027: 15 dias úteis')"); await foto(prod, "ferias-pessoa");
  assert(await prod.locator("#pessoa span.bg-brand").count() === 15, "dias no calendário");
  await prod.locator("#pessoa button:has-text('Retirar')").click(); await prod.click("button:has-text('Sim, retirar')"); await prod.waitForSelector("h2:has-text('0 dias úteis')");
  assert((await db`select colaborador_id c from ferias`).map((x) => x.c).join() === COLAB, "retirou o errado");
});

await teste("Formações: vários trabalhadores de uma vez, com e sem certificado, horas por trabalhador, editar e apagar", async () => {
  await prod.goto(`${BASE}/formacoes?ano=2027`); await abrir(prod, "Inserir formação");
  await prod.fill("#nome", "Trabalhos em altura"); await prod.fill("#formador", "Entidade X"); await prod.fill("#data_inicio", "2027-02-01"); await prod.fill("#data_fim", "2027-02-03"); await prod.fill("#horas", "12,5");
  await prod.selectOption("#certificado", "sim"); await prod.click("button:text-is('Inserir formação')"); await ok(prod, "Escolha pelo menos um trabalhador.");
  await prod.fill("input[type=search]", "metzner"); await prod.check("label:has-text('Lucas Metzner') input"); await prod.fill("input[type=search]", ""); await prod.check("label:has-text('Colab Teste') input >> nth=-1");
  await foto(prod, "formacoes-form"); await prod.click("button:text-is('Inserir formação')"); await ok(prod, "Formação registada com 2 trabalhadores.");
  const linha = prod.locator("tr:has-text('Trabalhos em altura')"); await linha.waitFor(); const t = await linha.textContent(); assert(t.includes("12,5") && t.includes("Com certificado") && t.includes("2 trabalhadores"), t);
  await linha.locator("a:text-is('Editar')").click(); await prod.waitForURL(/editar=/); await prod.fill("#horas", "14"); await prod.selectOption("#certificado", "nao"); await prod.uncheck("label:has-text('Colab Teste') input >> nth=-1");
  await prod.click("button:text-is('Guardar')"); await ok(prod, "Formação atualizada com 1 trabalhador."); await foto(prod, "formacoes");
  const [f] = await db`select horas::float8 h, certificado c, (select count(*)::int from formacao_trabalhadores) n from formacoes`; assert(f.h === 14 && !f.c && f.n === 1, JSON.stringify(f));
  await prod.goto(`${BASE}/formacoes?ano=2027&empresa=${h2p.id}`); await ok(prod, "Nenhuma formação em 2027 para a H2P.");
  await prod.goto(`${BASE}/formacoes?ano=2027`); assert(/Lucas Metzner.*114/.test((await prod.locator("tr:has-text('Lucas Metzner'):has-text('Volt Norte')").textContent())), "horas da pessoa");
  await linha.locator("button:text-is('Apagar')").click(); await linha.locator("button:text-is('Sim, apagar')").click(); await linha.waitFor({ state: "detached" });
});

await teste("Viaturas: trocar o trabalhador na lista", async () => {
  await prod.goto(`${BASE}/viaturas`); const l = prod.locator("tr:has-text('CC-11-DD')");
  await l.locator("select").selectOption(lucas.id); await l.locator("button:text-is('Trocar')").click(); await l.locator("td:nth-child(3):has-text('Lucas Metzner')").waitFor(); await foto(prod, "viaturas");
  const [m] = await db`select para_colaborador_id p from movimentos_viatura where viatura_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2' order by data desc limit 1`; assert(m.p === lucas.id, "sem histórico");
  await l.locator("select").selectOption("local:Oficina"); await l.locator("button:text-is('Trocar')").click(); await l.locator("td:nth-child(3):has-text('Oficina')").waitFor();
});

await teste("Trabalhadores: voltar à lista e às Empresas", async () => {
  await adm.goto(`${BASE}/empresas`); await adm.click("a:text-is('Todos os trabalhadores')"); await adm.click("a:text-is('Lucas Metzner')"); await adm.waitForURL(/de=lista/);
  await adm.click("a:text-is('← Trabalhadores')"); await adm.waitForURL(/\/colaboradores$/); await adm.click("a:text-is('← Empresas')"); await adm.waitForURL(/\/empresas$/);
});

await teste("Férias e Formações têm permissão própria: tirar Férias não fecha Formações", async () => {
  const tirar = () => db`delete from permissoes where perfil_codigo = 'PRODUCAO' and modulo = 'ferias' returning *`;
  const linhas = await tirar(); assert(linhas.length === 3 && linhas.every((l) => l.ambito === "todos"), JSON.stringify(linhas));
  try {
    await prod.goto(`${BASE}/ferias`); assert(!new URL(prod.url()).pathname.includes("ferias"), "abriu férias");
    await prod.goto(`${BASE}/formacoes`); assert(new URL(prod.url()).pathname === "/formacoes", "não abriu formações");
  } finally { await db`insert into permissoes ${db(linhas)}`; }
});

await teste("Colaborador não abre férias nem formações; no telemóvel nada transborda", async () => {
  const c = await sessao("colab@teste.pt");
  for (const u of ["ferias", "formacoes"]) { await c.goto(`${BASE}/${u}`); assert(!new URL(c.url()).pathname.includes(u), `abriu ${u}`); }
  await prod.setViewportSize({ width: 390, height: 844 });
  for (const u of ["ferias?ano=2027", "formacoes", `empresas/${sub.id}`, `ferias?ano=2027&pessoa=${COLAB}`]) {
    await prod.goto(`${BASE}/${u}`); const w = await prod.evaluate(() => document.documentElement.scrollWidth); assert(w <= 390, `${u} transborda: ${w}`);
  }
  await foto(prod, "telemovel-ferias");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
