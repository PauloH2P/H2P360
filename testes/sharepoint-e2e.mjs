#!/usr/bin/env node
// Testes da pasta da obra criada no SharePoint ao adjudicar, contra testes/mock-graph.mjs.
// Uso: testes/correr.sh sharepoint
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";
import { readSheet } from "read-excel-file/node";
import { gerarMsg } from "./email-msg.mjs";
import { MAPA_EXEMPLO, gerarMapa } from "./livro-orcamento.mjs";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const BD = process.env.BD ?? "h2p360_teste";
const SHOTS = process.env.SHOTS;
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: BD });
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; if (SHOTS) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/falha-${falhas}-${browser.contexts().indexOf(c)}.png` }).catch(() => {}); console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/sharepoint-e2e.mjs:\d+/g) || []).join(",")); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: `postgres://h2p360_app:teste_local@localhost:${process.env.PGPORT ?? 5433}/${BD}`, APP_URL: BASE },
}).toString().trim();
const PW = "cavalo bateria agrafo correto";
const browser = await pw.chromium.launch();
async function sessao(email) {
  const p = await (await browser.newContext({ deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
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

const ORC = "1_COMERCIAL/1.1 - ORÇAMENTOS";
const largar = (p, ...fs) => p.setInputFiles("[aria-label='Email e ficheiros do pedido']", fs.map(([name, buffer]) => ({ name, mimeType: "application/octet-stream", buffer })));
const email = (texto = "Segue o pedido.") => gerarMsg({ assunto: "FW: Pedido de orçamento", de: "Ricardo", deEmail: "ricardo@h2p.pt", data: "2026-12-28T10:00:00Z", texto,
  anexos: [{ nome: "Mapa.xlsx", dados: gerarMapa(MAPA_EXEMPLO) }, { nome: "Fotos.zip", dados: new Uint8Array(7_000_000).fill(3) }, { nome: "image001.png", dados: new Uint8Array([1]), cid: "a", escondido: true }] });

await teste("Orçamento novo a partir do email: preenche, cria a pasta do modelo e guarda o email e os anexos", async () => {
  await admin.goto(`${BASE}/orcamentos/novo`);
  assert(await admin.inputValue("#numero") === "H2P1000", `número ${await admin.inputValue("#numero")}`);
  await admin.selectOption("#responsavel_id", "66666666-6666-6666-6666-666666666666");
  await largar(admin, ["Pedido.msg", email()], ["Planta.pdf", Buffer.from("%PDF-1.4 planta")]);
  await ok(admin, "Dados lidos do email");
  for (const [k, v] of Object.entries({ nome: "Hotel do Mar", cliente_id: cli.id, pedido_por: "Ana Sá", contacto_email: "ana@obras.example", data_limite: "2027-01-29", local_obra: "Rua do Teste, Porto", tipo_obra: "Hotel", responsavel_id: "66666666-6666-6666-6666-666666666666" }))
    assert(await admin.inputValue(`#${k}`) === v, `${k} = ${await admin.inputValue(`#${k}`)}`);
  await ok(admin, "O ano da data limite não está escrito."); await foto(admin, "orcamento-email");
  await admin.click("button:has-text('Criar orçamento')"); await admin.waitForSelector("text=Orç_SECOS preenchida: 6 artigos, nas linhas 5 a 16", { timeout: 30000 });
  await ok(admin, "Sem sigla, a escolher à mão («??»): 1.3.1"); await ok(admin, "Sem quantidade no mapa: 1.2.2"); await foto(admin, "orcamento-mapa");
  await admin.click("a:has-text('Abrir o orçamento')"); await admin.waitForURL(/\/orcamentos\/[0-9a-f-]{36}$/);
  const e = await estado(), pasta = e.pastas.find((p) => /^1_COMERCIAL\/1\.1 - ORÇAMENTOS\/H2P1000 - [A-Z] - ORÇ - Hotel do Mar$/.test(p));
  assert(pasta && e.pastas.includes(`${pasta}/01_ConsultasClientes`), "pasta");
  assert(e.modelo.includes(`${pasta}/02_Processo/${pasta.split("/").pop()}.xlsx`) && e.modelo.includes(`${ORC}/H2P99999 - ORÇ - XXXXXX/02_Processo/H2P-XXX-ORÇ - XXXXX.xlsx`), JSON.stringify(e.modelo));
  const la = Object.fromEntries(e.ficheiros.filter((f) => f.caminho.startsWith(`${pasta}/01_ConsultasClientes/`)).map((f) => [f.caminho.split("/").pop(), f]));
  assert(Object.keys(la).sort().join() === "Fotos.zip,Mapa.xlsx,Pedido.msg,Planta.pdf,Resumo do Pedido.txt", Object.keys(la).join());
  assert(la["Fotos.zip"].bytes === 7_000_000 && la["Fotos.zip"].partes === 3, "envio por partes");
  assert(la["Resumo do Pedido.txt"].texto.includes("DATA DE ENTREGA: 29/01/2027") && la["Resumo do Pedido.txt"].texto.includes("CLIENTE: Cliente Pastas SA - Ana Sá, tel. 220 000 000"), la["Resumo do Pedido.txt"].texto);
  const s = (await readSheet(Buffer.from(e.alterados[`${pasta}/02_Processo/${pasta.split("/").pop()}.xlsx`], "base64"), "Orç_SECOS"));
  const linhas = s.filter((l) => l.includes("1.1.1") || l.includes("2.1.1")).map((l) => l.filter((c) => c !== null).slice(0, 6).map(String));
  assert(linhas.length === 2 && linhas[0].includes("CA") && linhas[0].includes("MT") && linhas[0].includes("120.5") && linhas[1].includes("RE"), JSON.stringify(linhas));
  assert((await abre(admin, `/pasta/orcamentos/${admin.url().split("/").pop()}`))?.includes("H2P1000"), "abrir a pasta");
});

await teste("Cliente que não está na lista é criado com o orçamento; um envio interrompido repete-se", async () => {
  await admin.goto(`${BASE}/orcamentos/novo`); await largar(admin, ["Novo.msg", email("NOVO CLIENTE")]); await ok(admin, "não está na lista de clientes");
  assert(await admin.inputValue("#cliente_novo") === "Construções Fictícias, Lda", "nome do cliente");
  // A primeira parte do primeiro ficheiro é recusada pelo SharePoint.
  let recusado = false;
  await admin.route("**/ficheiros", async (rota) => { if (!recusado && rota.request().method() === "PUT") { recusado = true; await modo("recusa"); } await rota.continue(); });
  // O nome da obra é o do pedido anterior: a app avisa e só cria se a pessoa insistir.
  await admin.click("button:has-text('Criar orçamento')"); await ok(admin, "Já há um orçamento com este nome de obra"); await ok(admin, "H2P1000 - Hotel do Mar"); await foto(admin, "orcamento-repetido");
  assert((await db`select 1 from orcamentos where numero = 'H2P1001'`).length === 0, "criado sem confirmar");
  await admin.click("button:has-text('Criar mesmo assim')"); await ok(admin, "Há 1 ficheiro por guardar."); await foto(admin, "orcamento-falha");
  await admin.click("button:has-text('Tentar outra vez')"); await admin.waitForSelector("text=Orç_SECOS preenchida", { timeout: 30000 }); await ok(admin, "Há orçamentos com nome parecido");
  const [c] = await db`select e.e_cliente, e.email from orcamentos o join empresas e on e.id = o.cliente_id where o.numero = 'H2P1001' and e.nome = 'Construções Fictícias, Lda'`;
  assert(c?.e_cliente && c.email === "ana@obras.example", JSON.stringify(c));
});

await teste("Na ficha: não escreve por cima, pergunta qual é o mapa e não substitui um Excel alterado entretanto", async () => {
  const [o] = await db`select id from orcamentos where numero = 'H2P1000'`;
  await admin.goto(`${BASE}/orcamentos/${o.id}`); await admin.click("button:has-text('Preencher a Orç_SECOS')"); await ok(admin, "já tem dados até à linha 16");
  await admin.goto(`${BASE}/orcamentos/novo`); await admin.fill("#nome", "Dois mapas"); await admin.selectOption("#cliente_id", cli.id);
  await largar(admin, ["Lote A.xlsx", Buffer.from(gerarMapa(MAPA_EXEMPLO))], ["Lote B.xlsx", Buffer.from(gerarMapa(MAPA_EXEMPLO.slice(0, 7)))]);
  await admin.click("button:has-text('Criar orçamento')"); await admin.waitForSelector("text=Diga qual é o mapa de quantidades", { timeout: 30000 });
  await admin.selectOption("#mapa_ficheiro", "Lote B.xlsx"); await modo("alterado"); await admin.click("button:text-is('Preencher')"); await ok(admin, "foi alterado no SharePoint enquanto");
  await admin.click("button:has-text('Tentar outra vez')"); await ok(admin, "Diga qual é o mapa"); await admin.selectOption("#mapa_ficheiro", "Lote B.xlsx");
  await admin.click("button:text-is('Preencher')"); await ok(admin, "Orç_SECOS preenchida: 2 artigos, nas linhas 5 a 8");
  const r = await colab.request.post(`${BASE}/orcamentos/${o.id}/mapa`, { headers: { origin: BASE }, data: { ficheiros: [] } }); assert(r.status() === 403, `colaborador ${r.status()}`);
});

await teste("Número que já tem pasta é recusado e o orçamento não é criado", async () => {
  await admin.goto(`${BASE}/orcamentos/novo`); await admin.fill("#numero", "H2P950"); await db`delete from orcamentos where numero = 'H2P950'`;
  await admin.fill("#nome", "Repetido"); await admin.selectOption("#cliente_id", cli.id); await admin.click("button:has-text('Criar orçamento')"); await ok(admin, "Já existe a pasta «H2P950");
  const [n] = await db`select count(*)::int n from orcamentos where numero = 'H2P950'`; assert(n.n === 0, "criado");
});

await teste("Se a cópia falhar, o orçamento fica criado e a pasta cria-se depois", async () => {
  await modo("falha"); await admin.goto(`${BASE}/orcamentos/novo`); await admin.fill("#nome", "Sem copia"); await admin.selectOption("#cliente_id", cli.id);
  await admin.click("button:has-text('Criar orçamento')"); await ok(admin, "A pasta não foi criada no SharePoint");
  const id = (await admin.getAttribute("a:has-text('Abrir o orçamento')", "href")).split("/").pop();
  await admin.goto(`${BASE}/pasta/orcamentos/${id}`); await admin.click("button:has-text('Criar a pasta a partir do modelo')"); await admin.waitForURL(`${BASE}/orcamentos/${id}`);
  assert((await abre(admin, `/pasta/orcamentos/${id}`))?.includes("Sem%20copia"), "pasta");
});

await teste("O envio só aceita o nosso SharePoint e quem tem permissão", async () => {
  const [o] = await db`select id from orcamentos where numero = 'H2P1000'`, rota = `${BASE}/orcamentos/${o.id}/ficheiros`;
  const put = (p, url) => p.request.put(rota, { headers: { origin: BASE, "x-envio": url, "x-intervalo": "bytes 0-0/1" }, data: Buffer.from("a") });
  for (const url of ["https://exemplo.pt/x", "https://h2plusenergy.sharepoint.com.exemplo.pt/x", "http://h2plusenergy.sharepoint.com/x", "http://localhost:4010/x"]) {
    const r = await put(admin, url); assert(r.status() === 502 && (await r.json()).erro === "Envio inválido.", `${url} ${r.status()}`);
  }
  assert((await put(colab, `${MOCK}/envio/0`)).status() === 403, "colaborador envia");
  assert((await colab.request.post(`${BASE}/orcamentos/ler`, { headers: { origin: BASE }, data: {} })).status() === 403, "colaborador lê");
  assert((await admin.request.put(rota, { headers: { origin: "https://exemplo.pt" }, data: "a" })).status() === 403, "outra origem");
});

await teste("Configurações: caminhos já preenchidos; uma pasta que não existe é recusada", async () => {
  await admin.goto(`${BASE}/configuracoes`); await foto(admin, "configuracoes");
  assert(await admin.inputValue("#c-pasta_orcamentos") === "1_COMERCIAL/1.1 - ORÇAMENTOS", "proposto");
  await admin.fill("#c-pasta_viaturas", "3_QAS/NAO_HA"); await admin.locator("form:has(#c-pasta_viaturas) button").first().click();
  await ok(admin, "A pasta «3_QAS/NAO_HA» não existe");
});

// ---------- Mapas comparativos e autos de subempreiteiros na pasta da obra ----------
const { default: lerExcel } = await import("read-excel-file/node");
const { default: escrever } = await import("write-excel-file/node");
const RAIZ = "2_PRODUCAO/2.1_IE/IE117 - SPARK";
const CA = `${RAIZ}/04_COMPRAS/41_MAPAS COMPARATIVOS/ca`;
const ficheiro = async (caminho) => (await estado()).ficheiros.find((f) => f.caminho === caminho);
const folha = async (caminho) => { const f = await ficheiro(caminho); assert(f, `falta ${caminho}`); return (await lerExcel(Buffer.from(f.conteudo, "base64")))[0]; };
const xlsx = (linhas) => escrever(linhas.map((l) => l.map((v) => (v === null ? null : { value: v }))), { sheet: "F" }).toBuffer();
const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const [spark] = await db`insert into obras (codigo, nome) values ('IE117', 'Spark') returning id`;
const forn = {};
for (const n of ["CABOS NORTE", "CABOS SUL"]) [forn[n]] = await db`insert into fornecedores (nome, email) values (${n}, 'x@teste.pt') returning id`;
const orcamentoXls = await xlsx([["ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM.", "VENDA", "SECO"], ["1.1", "Cabo 3G2,5", "m", 100, "CA", 2, 1.5], ["1.2", "Cabo 5G6", "m", 50, "CA", 6, 5], ["2.1", "Tomada", "un", 10, "AP", 12, 8], ["3.1", "Montagem", "h", 40, "MO", 25, 18]]);
let mapaCA;

await teste("Criar mapas cria uma pasta por família com o Excel do modelo; MO leva o modelo da mão de obra", async () => {
  await prod.goto(`${BASE}/mapas/novo?obra=${spark.id}`);
  await prod.selectOption("select[name=obra_id]", spark.id);
  await prod.setInputFiles("input[type=file]", { name: "orc.xlsx", mimeType: MIME, buffer: orcamentoXls });
  await prod.locator("main form button.btn, form button.btn").last().click(); await prod.waitForURL(/\/mapas\?obra=/);
  const m = await db`select id, familia_codigo f, excel_link, excel_erro from mapas where obra_id = ${spark.id} order by 2`;
  assert(m.length === 3 && m.every((x) => x.excel_link && !x.excel_erro), JSON.stringify(m)); mapaCA = m.find((x) => x.f === "CA").id;
  const ca = await folha(`${CA}/MC_IE117_CA.xlsx`); // aproveita a pasta "ca" que já existia
  assert(ca.sheet === "MC_" && ca.data[6][7] === 500 && ca.data[6][9] === 400, JSON.stringify(ca.data[6]));
  await folha(`${CA.slice(0, -2)}AP/MC_IE117_AP.xlsx`);
  assert((await folha(`${CA.slice(0, -2)}MO/MC_IE117_MO.xlsx`)).sheet === "MC_MO", "modelo MO");
});

await teste("Largar a proposta e guardar arquiva o ficheiro na pasta da família e atualiza o Excel", async () => {
  for (const f of Object.values(forn)) await db`insert into propostas_fornecedor (mapa_id, fornecedor_id, data_pedido) values (${mapaCA}, ${f.id}, current_date)`;
  const [p] = await db`select id from propostas_fornecedor where mapa_id = ${mapaCA} and fornecedor_id = ${forn["CABOS SUL"].id}`;
  await prod.goto(`${BASE}/mapas/${mapaCA}?precos=${p.id}`);
  const proposta = await xlsx([["Artigo", "Descrição", "Quantidade", "Preço unit."], ["1.1", "Cabo 3G2,5", 100, 1.3], ["1.2", "Cabo 5G6", 50, 4.8]]);
  await prod.setInputFiles("input[aria-label='Proposta a ler']", { name: "S-12.xlsx", mimeType: MIME, buffer: proposta });
  await ok(prod, "Preços encontrados para 2 de 2"); await ok(prod, "fica arquivado na pasta da família"); await foto(prod, "proposta-arquivar");
  await prod.click("button:has-text('Guardar proposta')"); await ok(prod, "arquivada como «CABOS SUL - S-12.xlsx»");
  const arq = await ficheiro(`${CA}/CABOS SUL - S-12.xlsx`); assert(arq && arq.conteudo === Buffer.from(proposta).toString("base64"), "ficheiro arquivado diferente");
  const [g] = await db`select link from propostas_fornecedor where id = ${p.id}`; assert(g.link.includes("CABOS%20SUL%20-%20S-12.xlsx"), g.link);
  const f = await folha(`${CA}/MC_IE117_CA.xlsx`); assert(f.data[5].includes("CABOS SUL") && f.data[6].includes(370), JSON.stringify(f.data[6]));
  await prod.click("button:has-text('Guardar proposta')"); await prod.waitForTimeout(1500);
  assert((await estado()).ficheiros.filter((x) => x.caminho.includes("S-12")).length === 1, "arquivou duas vezes");
});

await teste("Um Excel alterado à mão não é substituído sem confirmar; uma falha do SharePoint não perde a adjudicação", async () => {
  await fetch(`${MOCK}/editar`, { method: "POST", body: JSON.stringify({ caminho: `${CA}/MC_IE117_CA.xlsx` }) });
  const antes = (await ficheiro(`${CA}/MC_IE117_CA.xlsx`)).versoes;
  await prod.goto(`${BASE}/mapas/${mapaCA}`); await prod.click("button:text-is('Adjudicar')");
  await prod.waitForSelector("text=Adjudicado a CABOS SUL"); await ok(prod, "alterado à mão"); await foto(prod, "excel-alterado");
  assert((await ficheiro(`${CA}/MC_IE117_CA.xlsx`)).versoes === antes, "substituiu");
  await prod.click("button:has-text('Substituir pelo da app')"); await prod.click("button:has-text('Sim, substituir')"); await ok(prod, "Excel atualizado no SharePoint.");
  assert((await ficheiro(`${CA}/MC_IE117_CA.xlsx`)).versoes === antes + 1, "não substituiu");
  await modo("recusa"); await prod.click("button:has-text('Anular adjudicação')"); await prod.click("button:has-text('Sim, anular')");
  await prod.waitForSelector("text=Por adjudicar"); await ok(prod, "não tem autorização para escrever");
  await prod.click("button:has-text('Atualizar Excel')"); await prod.waitForSelector("text=não tem autorização para escrever", { state: "detached" });
});

await teste("Um mapa que uma pessoa já tinha na pasta fica intacto", async () => {
  const [o] = await db`insert into obras (codigo, nome, pasta_sharepoint) values ('IE118', 'Outra', ${`${BASE_SP}/2.1_IE/IE117%20-%20SPARK`}) returning id`;
  const caminho = `${CA}/MC_IE118_CA.xlsx`;
  await fetch(`${MOCK}/editar`, { method: "POST", body: JSON.stringify({ caminho }) });
  const [m] = await db`insert into mapas (obra_id, familia_codigo, tipo, objetivo_pct) values (${o.id}, 'CA', 'material', 10) returning id`;
  await prod.goto(`${BASE}/mapas/${m.id}`); await prod.click("button:has-text('Criar Excel no SharePoint')"); await prod.waitForSelector("a:text-is('Excel no SharePoint')");
  assert((await ficheiro(caminho)).pessoa && (await ficheiro(caminho.replace(".xlsx", " 1.xlsx"))), "mexeu no ficheiro da pessoa");
});

let auto;
await teste("Auto de horas: o mapa do subempreiteiro preenche a grelha, avisa das diferenças e pede o valor/hora", async () => {
  const [e] = await db`insert into empresas (nome, e_subempreiteiro) values ('Volt Sul', true) returning id`;
  const [rui] = await db`insert into colaboradores (nome, empresa_id, perfil, perfil_codigo) values ('Rui Paz', ${e.id}, 'colaborador', 'COLABORADOR') returning id`;
  await prod.goto(`${BASE}/autos-horas/novo`); await prod.selectOption("#obra_id", spark.id); await prod.selectOption("#empresa_id", e.id);
  const pdf = { name: "horas nov.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nteste") };
  await prod.setInputFiles("input[aria-label='Mapa de horas a ler']", pdf);
  await ok(prod, "Dia 28 pouco legível."); await ok(prod, "diz 24 horas e a grelha tem 23,5");
  assert(await prod.inputValue("#inicio") === "2026-10-26" && await prod.inputValue("#fim") === "2026-11-25", "período");
  await prod.click("button:has-text('Guardar auto')"); await ok(prod, "Falta o valor/hora de Rui Paz.");
  await prod.fill("input[aria-label='Valor por hora de Rui Paz']", "abc"); await prod.click("button:has-text('Guardar auto')"); await ok(prod, "Não percebo o número");
  await prod.fill("input[aria-label='Valor por hora de Rui Paz']", "16,5"); await prod.fill("input[aria-label='Rui Paz, 2026-10-27']", "8"); await foto(prod, "auto-grelha");
  await prod.waitForSelector("text=a grelha tem", { state: "detached" }).catch(() => {});
  await prod.click("button:has-text('Guardar auto')"); await prod.waitForURL(/\/autos-horas\/[0-9a-f-]{36}$/); auto = prod.url().split("/").pop(); await foto(prod, "auto");
  const l = await db`select data, funcionario, colaborador_id, horas::float8 h, valor_hora::float8 v from autos_horas_linhas where auto_id = ${auto} order by data, ordem`;
  assert(l.length === 3 && l[0].colaborador_id === rui.id && l[0].v === 16.5 && l[2].h === 8, JSON.stringify(l));
  const pasta = `${RAIZ}/03_AUTOS_MEDIÇÃO/32_SUBEMPREITEIROS/2026-11 NOV/Volt Sul`;
  const f = await folha(`${pasta}/IE117 - Spark_NOV26_Volt Sul.xlsx`); assert(f.sheet === "Auto" && f.data.some((x) => x.includes("TOTAL") && x.includes(24) && x.includes(376)), "Excel");
  assert(await ficheiro(`${pasta}/horas nov.pdf`), "mapa por arquivar");
});

await teste("Auto de horas: as mesmas horas não entram em dois autos; validado não se altera e reabre-se", async () => {
  const dados = { obra_id: spark.id };
  const [a] = await db`select empresa_id from autos_horas where id = ${auto}`;
  await prod.goto(`${BASE}/autos-horas/novo`); await prod.selectOption("#obra_id", dados.obra_id); await prod.selectOption("#empresa_id", a.empresa_id);
  await prod.fill("#inicio", "2026-10-26"); await prod.fill("#fim", "2026-10-30"); await prod.click("button:has-text('+ Funcionário')");
  await prod.fill("input[aria-label='Nome do funcionário']", "RUI PAZ"); await prod.fill("input[placeholder='€/hora']", "16"); await prod.fill("input[aria-label='RUI PAZ, 2026-10-26']", "4");
  await prod.click("button:has-text('Guardar auto')"); await ok(prod, "já tem horas de 26/10/2026 noutro auto desta obra");
  await prod.goto(`${BASE}/autos-horas/${auto}`); await prod.click("button:has-text('Validar auto')"); await prod.waitForSelector("text=Validado por");
  assert(!(await prod.locator("a:text-is('Alterar')").count()) && !(await prod.locator("button:has-text('Apagar auto')").count()), "altera validado");
  await prod.click("button:has-text('Reabrir')"); await prod.click("button:has-text('Sim, reabrir')"); await prod.click("a:text-is('Alterar')");
  await prod.fill("input[aria-label='Ana Sá, 2026-10-27']", "2,5"); await prod.click("button:has-text('Guardar alterações')"); await prod.waitForURL(new RegExp(`${auto}$`)); await ok(prod, "26,5");
  assert((await prod.request.get(`${BASE}/autos-horas/${auto}/excel`)).headers()["content-type"] === MIME, "descarregar");
  assert((await estado()).ficheiros.filter((x) => x.caminho.includes("_NOV26_")).length === 1, "Excel repetido");
  await prod.goto(`${BASE}/autos-horas`); await prod.waitForSelector("td:has-text('Volt Sul')"); await foto(prod, "autos");
});

await teste("Auto de horas: traz as horas lançadas na app; quem não tem permissão não entra", async () => {
  const [a] = await db`select empresa_id from autos_horas where id = ${auto}`; const [rui] = await db`select id from colaboradores where nome = 'Rui Paz'`;
  await db`insert into registos_horas (data, tipo, obra_id, colaborador_id, h_normal, h_extra, custo_hora) values ('2026-12-01', 'obra', ${spark.id}, ${rui.id}, 8, 2, 15)`;
  await prod.goto(`${BASE}/autos-horas/novo`); await prod.selectOption("#obra_id", spark.id); await prod.selectOption("#empresa_id", a.empresa_id);
  await prod.fill("#inicio", "2026-12-01"); await prod.fill("#fim", "2026-12-31"); await prod.click("button:has-text('Trazer as horas')");
  await prod.waitForSelector("input[aria-label='Rui Paz, 2026-12-01']"); assert(await prod.inputValue("input[aria-label='Rui Paz, 2026-12-01']") === "10", "horas");
  assert(await prod.inputValue("input[aria-label='Valor por hora de Rui Paz']") === "15", "valor");
  await colab.goto(`${BASE}/autos-horas/${auto}`); assert(!colab.url().includes("autos-horas"), "colaborador entra");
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
