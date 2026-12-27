#!/usr/bin/env node
// Testes da pasta da obra criada no SharePoint ao adjudicar, contra testes/mock-graph.mjs.
// Uso: testes/correr.sh sharepoint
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
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/sharepoint-e2e.mjs:\d+/g) || []).join(",")); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: `postgres://h2p360_app:teste_local@localhost:5433/${BD}`, APP_URL: BASE },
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

const MOCK = "http://localhost:4011";
const estado = async () => (await fetch(`${MOCK}/estado`)).json();
const modo = (m) => fetch(`${MOCK}/modo`, { method: "POST", body: JSON.stringify({ modo: m }) });

const [cli] = await db`insert into empresas (nome, nif, e_cliente) values ('Cliente Pastas SA', '501442600', true) returning id`;
const orcamento = async (numero, nome) => {
  const [o] = await db`insert into orcamentos (numero, nome, cliente_id, pasta_sharepoint) values (${numero}, ${nome}, ${cli.id}, 'https://h2plusenergy.sharepoint.com/sites/GESTAO/orc') returning id`;
  await db`insert into orcamento_versoes (orcamento_id, versao, valor) values (${o.id}, 0, 1000)`;
  return o.id;
};
const prod = await sessao("producao@teste.pt");
async function preencher(orc, codigo) {
  await prod.goto(`${BASE}/orcamentos/${orc}`);
  await prod.fill("#codigo", codigo); await prod.fill("#localidade", "Porto"); await prod.selectOption("#diretor_obra_id", "66666666-6666-6666-6666-666666666666");
}
async function adjudicar() {
  await prod.click("button:has-text('Adjudicar e abrir obra')"); await prod.click("button:has-text('Sim, adjudicar')");
}
const BASE_SP = "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados/2_PRODUCAO";

await teste("Adjudicar cria a pasta no local escolhido e guarda o link na obra", async () => {
  await preencher(await orcamento("H2P900", "Escola: Nova / Fase 2"), "IE300");
  await prod.click("button:has-text('Escolher outro local')"); await prod.waitForSelector("li:has-text('IE117 - SPARK')");
  assert(!(await prod.locator("li:has-text('mapa.xlsx')").count()), "mostra ficheiros");
  await prod.click("fieldset button:text-is('2_PRODUCAO')"); await prod.click("li button:text-is('2.2_AVAC')");
  await ok(prod, "Sem subpastas."); await foto(prod, "local");
  await prod.click("button:has-text('Usar este local')"); await adjudicar();
  await prod.waitForURL(/\/obras\/[0-9a-f-]{36}$/);
  const { copias, pastas } = await estado();
  assert(copias.length === 1 && copias[0].de === "2_PRODUCAO/2.1_IE/IE000 - NOME OBRA" && copias[0].caminho === "2_PRODUCAO/2.2_AVAC/IE300 - Escola- Nova - Fase 2", JSON.stringify(copias));
  assert(pastas.includes(copias[0].caminho), "cópia não terminou");
  assert(await prod.getAttribute("a:text-is('pasta da obra')", "href") === `${BASE_SP}/2.2_AVAC/IE300%20-%20Escola-%20Nova%20-%20Fase%202`, "link");
  assert(!(await prod.locator("summary:has-text('Criar a pasta da obra')").count()), "volta a oferecer a pasta");
});

let orc;
await teste("Se a obra já tem pasta nesse local, avisa e não abre a obra", async () => {
  orc = await orcamento("H2P901", "Spark"); await preencher(orc, "IE117"); await adjudicar();
  await ok(prod, "Já existe a pasta «IE117 - SPARK»");
  const [n] = await db`select count(*)::int n from obras where codigo = 'IE117'`; assert(n.n === 0, "obra aberta");
});

await teste("Um local fora da pasta das obras é recusado no servidor", async () => {
  for (const l of ["3_PRIVADO", "2_PRODUCAO/../3_PRIVADO", "2_PRODUCAO/2.1_IE/IE000 - NOME OBRA"]) {
    await preencher(orc, "IE301");
    await prod.locator("input[name=local_pasta]").evaluate((e, v) => { e.value = v; }, l); await adjudicar();
    await prod.waitForSelector("form p[role=alert]");
  }
  const [n] = await db`select count(*)::int n from obras where codigo = 'IE301'`; assert(n.n === 0, "obra aberta");
});

await teste("Se a cópia falhar a obra fica aberta e a pasta cria-se na ficha da obra", async () => {
  await modo("falha"); await preencher(orc, "IE301"); await adjudicar();
  await prod.waitForURL(/\/obras\/[0-9a-f-]{36}\?pasta=erro$/); await ok(prod, "não conseguiu criar a pasta"); await foto(prod, "obra-erro");
  await prod.click("button:text-is('Criar pasta')");
  await prod.waitForSelector(`a[href="${BASE_SP}/2.1_IE/IE301%20-%20Spark"]`);
});

await teste("Sem a opção marcada, adjudica sem criar pasta", async () => {
  const antes = (await estado()).copias.length;
  await preencher(await orcamento("H2P902", "Sem pasta"), "IE302"); await prod.uncheck("input[name=criar_pasta]"); await adjudicar();
  await prod.waitForURL(/\/obras\/[0-9a-f-]{36}$/); assert((await estado()).copias.length === antes, "criou pasta");
});

await teste("Segredo errado: mensagem clara", async () => {
  await db`insert into configuracoes (chave, valor, segredo) values ('m365_client_secret', 'errado', true)`;
  await prod.goto(`${BASE}/orcamentos/${await orcamento("H2P903", "Segredo")}`);
  await prod.click("button:has-text('Escolher outro local')"); await ok(prod, "recusou as credenciais");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
