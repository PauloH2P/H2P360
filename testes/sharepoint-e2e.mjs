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
/** Para onde a app encaminha uma página de pasta (sem sair para o SharePoint). Null se mostrar a página. */
const abre = async (p, caminho) => (await p.request.get(`${BASE}${caminho}`, { maxRedirects: 0 })).headers().location ?? null;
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
  assert(await abre(prod, new URL(await prod.getAttribute("a:text-is('pasta da obra')", "href"), BASE).pathname) === `${BASE_SP}/2.2_AVAC/IE300%20-%20Escola-%20Nova%20-%20Fase%202`, "link");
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
  await prod.waitForSelector("summary:has-text('Criar a pasta da obra')", { state: "detached" });
  const [o] = await db`select pasta_sharepoint p from obras where codigo = 'IE301'`; assert(o.p === `${BASE_SP}/2.1_IE/IE301%20-%20Spark`, o.p);
});

await teste("Sem a opção marcada, adjudica sem criar pasta", async () => {
  const antes = (await estado()).copias.length;
  await preencher(await orcamento("H2P902", "Sem pasta"), "IE302"); await prod.uncheck("input[name=criar_pasta]"); await adjudicar();
  await prod.waitForURL(/\/obras\/[0-9a-f-]{36}$/); assert((await estado()).copias.length === antes, "criou pasta");
});

const GESTAO = "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados";
const semLink = async (numero) => (await db`insert into orcamentos (numero, nome, cliente_id) values (${numero}, 'Teste pasta', ${cli.id}) returning id`)[0].id;

await teste("A pasta do orçamento abre pelo número, mesmo arrumada noutra pasta ou com o nome mudado", async () => {
  const O = `${GESTAO}/1_COMERCIAL/1.1%20-%20OR%C3%87AMENTOS`;
  const id = await semLink("H2P950");
  await prod.goto(`${BASE}/orcamentos/${id}`);
  assert(await prod.getAttribute("a:text-is('pasta')", "href") === `/pasta/orcamentos/${id}`, "sem link na ficha");
  assert(await abre(prod, `/pasta/orcamentos/${id}`) === `${O}/H2P950%20-%20M%20-%20OR%C3%87%20-%20Hotel`, "direta");
  assert(await abre(prod, `/pasta/orcamentos/${await semLink("H2P120")}`) === `${O}/H2P_1-250/H2P120%20-%20H%20-%20OR%C3%87%20-%20Antigo`, "arrumada");
  await db`update orcamentos set pasta_sharepoint = ${`${O}/H2P950%20-%20D%20-%20OR%C3%87%20-%20Hotel`} where id = ${id}`;
  assert((await abre(prod, `/pasta/orcamentos/${id}`))?.includes("H2P950%20-%20M"), "link antigo");
});

await teste("Com várias pastas deixa escolher; sem nenhuma, diz", async () => {
  await prod.goto(`${BASE}/pasta/orcamentos/${await semLink("H2P951")}`); await ok(prod, "Há mais de uma pasta");
  assert(await prod.locator("main li a, .cartao li a").count() >= 2, "lista"); await foto(prod, "varias-pastas");
  await prod.goto(`${BASE}/pasta/orcamentos/${await semLink("H2P999")}`); await ok(prod, "Não encontrei nenhuma pasta para H2P999");
});

const admin = await sessao("admin@teste.pt");
const colab = await sessao("colab@teste.pt");
await teste("Obra, QAS e viatura abrem as suas pastas; as ferramentas abrem a pasta geral", async () => {
  const [o] = await db`insert into obras (codigo, nome) values ('IE040', 'Loja') returning id`;
  assert(await abre(prod, `/pasta/obras/${o.id}`) === `${BASE_SP}/2.1_IE/IE040%20-%20LOJA`, "obra");
  assert(await abre(prod, `/pasta/qas/${o.id}`) === `${GESTAO}/3_QAS/3.5_OBRAS/1_Fechadas/IE40_Loja`, "qas");
  assert(await abre(prod, "/pasta/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1") === `${GESTAO}/3_QAS/3.7_VIATURAS/01%20-%20KANGOO_AA-00-BB`, "viatura");
  await prod.goto(`${BASE}/ferramentas`); await prod.waitForSelector(`a[href="${GESTAO}/3_QAS/3.8_EQUIPAMENTOS"]`);
  assert(!(await abre(colab, `/pasta/obras/${o.id}`))?.includes("sharepoint"), "obra alheia");
  assert(!(await abre(colab, "/pasta/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2"))?.includes("sharepoint"), "viatura alheia");
});

await teste("Empresa e trabalhadores abrem as suas pastas, só a quem pode ver a ficha", async () => {
  const [e] = await db`insert into empresas (nome, nif, e_subempreiteiro) values ('Volt Norte, Lda', null, true) returning id`;
  const [t] = await db`insert into colaboradores (nome, empresa_id, perfil, perfil_codigo) values ('Lucas de Castro Metzner', ${e.id}, 'colaborador', 'COLABORADOR') returning id`;
  const [n] = await db`insert into colaboradores (nome, empresa_id, perfil, perfil_codigo) values ('Sem Pasta Nenhuma', ${e.id}, 'colaborador', 'COLABORADOR') returning id`;
  const S = `${GESTAO}/3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte`;
  await prod.goto(`${BASE}/empresas/${e.id}`);
  assert(await prod.getAttribute("a:text-is('Pasta no SharePoint')", "href") === `/pasta/empresas/${e.id}`, "sem link na ficha");
  assert(await abre(prod, `/pasta/empresas/${e.id}`) === S, "empresa");
  assert(await abre(prod, `/pasta/trabalhadores/${t.id}`) === `${S}/Trabalhadores/Lucas_Metzner`, "trabalhador");
  await prod.goto(`${BASE}/pasta/trabalhadores/${n.id}`); await ok(prod, "Não encontrei nenhuma pasta para Sem Pasta Nenhuma");
  const h2p = "/pasta/trabalhadores/22222222-2222-2222-2222-222222222222";
  assert(await abre(admin, h2p) === `${GESTAO}/3_QAS/3.2_RH/322_TRABALHADORES/H2P/026_Colab_Teste`, "trabalhador da H2P");
  for (const c of [`/pasta/empresas/${e.id}`, `/pasta/trabalhadores/${t.id}`, h2p]) assert(!(await abre(colab, c))?.includes("sharepoint"), `sem permissão: ${c}`);
});

await teste("Configurações: caminhos já preenchidos; uma pasta que não existe é recusada", async () => {
  await admin.goto(`${BASE}/configuracoes`); await foto(admin, "configuracoes");
  assert(await admin.inputValue("#c-pasta_orcamentos") === "1_COMERCIAL/1.1 - ORÇAMENTOS", "proposto");
  await admin.fill("#c-pasta_viaturas", "3_QAS/NAO_HA"); await admin.locator("form:has(#c-pasta_viaturas) button").first().click();
  await ok(admin, "A pasta «3_QAS/NAO_HA» não existe");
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
