#!/usr/bin/env node
// Testes do fluxo orçamento → versões → adjudicação → obra → mapa comparativo → compras → encomenda, bobines, autos, análise, empresas, QR code e níveis (migração 0020).
// Uso: testes/correr.sh fluxo
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { abrirBD, urlBD } from "./bd.mjs";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const BASE = process.env.BASE ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS;
const db = await abrirBD();
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/fluxo-e2e.mjs:\d+/g) || []).join(",")); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const link = (email) => execFileSync("node", ["scripts/link-password.mjs", email], {
  env: { ...process.env, DATABASE_URL: urlBD, APP_URL: BASE },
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
const ENC = "55555555-5555-5555-5555-555555555555", COL = "22222222-2222-2222-2222-222222222222";

const [cli] = await db`insert into empresas (nome, nif, e_cliente) values ('Cliente Teste SA', '501442600', true) returning id`;
const [f1] = await db`insert into fornecedores (nome, email) values ('Cabos Norte', 'a@a.pt') returning id`;
await db`insert into fornecedores (nome, email) values ('Cabos Sul', 'b@b.pt') returning id`;
const prod = await sessao("producao@teste.pt");
const admin = await sessao("admin@teste.pt");
const enc = await sessao("encarregado@teste.pt");
const colab = await sessao("colab@teste.pt");

await teste("Menu com os submenus pedidos, pela ordem", async () => {
  const esperado = {
    "/orcamentos": ["Orçamentos", "Propostas Fornecedores"],
    "/clientes": ["Clientes", "Fornecedores", "Obras", "Mapa Comparativo", "Documentos", "Registo de Horas", "Controlo de Bobines", "Moradas de Descarga"],
    "/empresas": ["Empresas", "Documentação e Registos", "Viaturas", "Ferramentas"],
    "/compras": ["Compras", "Faturação", "Análise"],
    "/artigos": ["Artigos", "Famílias", "Utilizadores", "Conf. Documentos", "Emails Padrão", "Séries", "Tipos de Documentos", "Unidades de Medida", "Acréscimo das Horas", "Menus", "Níveis de Acesso", "Segurança", "Configurações"],
  };
  for (const [url, nomes] of Object.entries(esperado)) {
    const r = await admin.goto(BASE + url); assert(r.status() === 200, `${url} ${r.status()}`);
    const vistos = (await admin.locator("aside nav a, nav[aria-label*=ubmenu] a").allTextContents()).map((t) => t.trim());
    const pos = nomes.map((n) => vistos.indexOf(n));
    assert(pos.every((x, i) => x >= 0 && (i === 0 || x > pos[i - 1])), `${url}: ${vistos.join(" | ")}`);
  }
});

await teste("Todas as páginas do ADMIN abrem", async () => {
  await admin.goto(`${BASE}/niveis-acesso?perfil=ADMIN`);
  const hrefs = ["orcamentos", "orcamentos/novo", "propostas", "clientes", "fornecedores", "obras", "mapas", "mapas/novo", "documentos-emitidos", "horas", "bobines", "bobines/nova", "moradas", "empresas", "colaboradores", "documentos",
    "documentos?estado=em_falta", "viaturas", "ferramentas", "ferias", "formacoes", "compras", "faturacao", "analise", "analise?vista=anual", "custos", "artigos", "familias", "utilizadores", "conf-documentos", "emails-padrao", "series", "tipos-documento", "unidades-medida",
    "fatores-horas", "menus", "seguranca", "configuracoes", "ler-qr", "etiquetas/ferramentas", "etiquetas/viaturas"];
  for (const h of hrefs) {
    const r = await admin.goto(`${BASE}/${h}`);
    assert(r.status() === 200 && new URL(admin.url()).pathname === `/${h.split("?")[0]}`, `${h}: ${r.status()} ${admin.url()}`);
    assert(!(await admin.content()).includes("Application error"), h);
  }
  return `${hrefs.length} páginas`;
});

let orc, obra;
await teste("Orçamento: criar, valores da R0, nova versão R1", async () => {
  await prod.goto(`${BASE}/orcamentos/novo`);
  assert(await prod.inputValue("#numero") === "H2P001", "número sugerido");
  await prod.fill("#nome", "Escola Nova"); await prod.selectOption("#cliente_id", cli.id); await prod.fill("#pedido_por", "Eng. Silva");
  // Um link do OneDrive pessoal é recusado; o caminho sincronizado passa a link do site.
  await prod.fill("#pasta_sharepoint", "https://h2plusenergy-my.sharepoint.com/personal/x/Documents/1_COMERCIAL");
  await prod.click("button:has-text('Criar orçamento')"); await ok(prod, "OneDrive pessoal");
  await prod.fill("#pasta_sharepoint", "C:\\Users\\X\\H2Plus Energy Lda\\GESTAO - Documentos\\1_COMERCIAL\\H2P001");
  await prod.click("button:has-text('Criar orçamento')"); await prod.waitForURL(/\/orcamentos\/[0-9a-f-]{36}$/);
  orc = prod.url().split("/").pop();
  assert(await prod.getAttribute("a:text-is('pasta')", "href") === "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados/1_COMERCIAL/H2P001", "link da pasta");
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
  assert(await prod.inputValue("#data_envio") === hoje, "data de envio da R0 pré-preenchida com hoje");
  await prod.fill("#data_envio", "2026-12-20"); await prod.click("button:has-text('Guardar versão')"); await ok(prod, "Indique o valor antes");
  await prod.fill("#valor", "10000"); await prod.fill("#seco", "8000"); await prod.click("button:has-text('Guardar versão')"); await ok(prod, "Versão guardada.");
  await prod.click("button:has-text('Criar versão R1')"); await prod.click("button:has-text('Sim, criar versão')"); await ok(prod, "Valores da versão R1");
  assert(await prod.inputValue("#data_envio") === hoje, "data de envio da R1 pré-preenchida com hoje");
  await prod.fill("#valor", "9500,50"); await prod.fill("#data_envio", "2026-12-21"); await prod.click("button:has-text('Guardar versão')");
  await prod.waitForSelector("td:has-text('9500,50'), td:has-text('9 500,50'), td:has-text('9 500,50')");
  await prod.goto(`${BASE}/orcamentos`);
  const t = (await prod.locator("tr:has-text('H2P001')").textContent()).replace(/\s/g, " ");
  for (const x of ["Cliente Teste SA", "Eng. Silva", "Escola Nova", "R1", "500,50", "21/12/2026"]) assert(t.includes(x), `${x} em ${t}`);
  await foto(prod, "orcamentos");
});

await teste("Proposta de fornecedor para o orçamento: pedir e receber", async () => {
  await prod.goto(`${BASE}/propostas?orcamento=${orc}`);
  await prod.selectOption("#fornecedor_id", f1.id); await prod.fill("#data_pedido", "2026-12-15");
  await prod.click("button:has-text('Registar pedido')"); await ok(prod, "Pedido registado.");
  await prod.click("summary:has-text('Registar receção')");
  await prod.fill("input[name=valor]", "750"); await prod.locator("td button:has-text('Guardar')").click(); await prod.waitForSelector("td:has-text('750,00')");
  const t = await prod.locator("tbody tr").first().textContent();
  for (const x of ["Cabos Norte", "15/12/2026", "H2P001"]) assert(t.includes(x), t);
  await foto(prod, "propostas");
});

await teste("Adjudicar uma versão abre a obra com cliente, valor e margem", async () => {
  await prod.goto(`${BASE}/orcamentos/${orc}`);
  await prod.fill("#codigo", "IE200"); await prod.fill("#localidade", "Porto"); await prod.selectOption("#diretor_obra_id", "66666666-6666-6666-6666-666666666666");
  await foto(prod, "orcamento");
  await prod.click("button:has-text('Adjudicar e abrir obra')"); await prod.click("button:has-text('Sim, adjudicar')");
  await prod.waitForURL(/\/obras\/[0-9a-f-]{36}$/); obra = prod.url().split("/").pop();
  const [o] = await db`select o.cliente_id, o.valor_adjudicado::float8 v, o.margem_prevista_pct::float8 m, r.estado, r.obra_id from obras o join orcamentos r on r.id = ${orc} where o.id = ${obra}`;
  assert(o.cliente_id === cli.id && o.v === 9500.5 && Math.abs(o.m - 15.8) < 0.1 && o.estado === "adjudicado" && o.obra_id === obra, JSON.stringify(o));
  await prod.goto(`${BASE}/orcamentos/${orc}`);
  assert(!(await prod.locator("button:has-text('Guardar versão')").count()), "versão ainda editável");
});

let mapa;
await teste("Importar o Excel cria um mapa por família e aparece em Compras", async () => {
  await prod.goto(`${BASE}/mapas/novo?obra=${obra}`);
  await prod.setInputFiles("#ficheiro", { name: "x.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("nada") });
  await prod.click("button:has-text('Criar mapas')"); await ok(prod, "não é um Excel válido");
  await prod.setInputFiles("#ficheiro", "testes/orcamento.xlsx"); await prod.click("button:has-text('Criar mapas')");
  await prod.waitForURL(/\/mapas\?obra=/);
  assert(await prod.locator("tbody tr").count() === 2, "mapas != 2");
  const [m] = await db`select m.id, t.venda::float8 v, t.seco::float8 s, t.objetivo::float8 o from mapas m join mapas_totais t on t.mapa_id = m.id where m.familia_codigo = 'CAB'`;
  assert(m.v === 500 && m.s === 400 && m.o === 360, JSON.stringify(m)); mapa = m.id;
  await prod.goto(`${BASE}/compras?ver=mapas`); assert(await prod.locator("tbody tr:has-text('por adjudicar')").count() === 2, "não aparecem em Compras");
});

await teste("Eliminar um mapa na listagem: pede confirmação e mantém o filtro", async () => {
  const [x] = await db`insert into mapas (obra_id, familia_codigo, tipo) values (${obra}, 'CAB', 'mao_obra') returning id`;
  await prod.goto(`${BASE}/mapas?obra=${obra}&q=cab`);
  const linha = prod.locator("tbody tr:has-text('Mão de obra')");
  await linha.locator("button:text-is('Eliminar')").click();
  assert((await db`select 1 from mapas where id = ${x.id}`).length === 1, "apagou sem confirmar");
  await linha.locator("button:has-text('Sim, eliminar')").click(); await linha.waitFor({ state: "detached" });
  assert(!(await db`select 1 from mapas where id = ${x.id}`).length, "não apagou");
  assert(new URL(prod.url()).searchParams.get("q") === "cab", "perdeu o filtro");
  await foto(prod, "mapas-lista");
  await prod.goto(`${BASE}/compras?ver=mapas`); assert(!(await prod.locator("button:text-is('Eliminar')").count()), "eliminar em Compras");
});

await teste("Pedir propostas, preencher preços, comparar e adjudicar", async () => {
  await db`update fornecedores set tipos = '{material}' where id = ${f1.id}`; // o outro fica sem tipo
  await prod.goto(`${BASE}/mapas/${mapa}`);
  const eml = [], tipoF = "[aria-label='Tipo de fornecedor']", caixa = (n) => prod.locator(`details label:has-text('${n}')`).count();
  assert(await prod.inputValue(tipoF) === "material" && await caixa("Cabos Norte") === 1 && await caixa("Cabos Sul") === 0, "não começou no tipo do mapa");
  await prod.selectOption(tipoF, "sem"); assert(await caixa("Cabos Norte") === 0 && await caixa("Cabos Sul") === 1, "filtro sem tipo");
  await prod.selectOption(tipoF, "equipamentos"); assert(await caixa("Cabos") === 0, "filtro equipamentos");
  await prod.selectOption(tipoF, "material");
  prod.on("download", async (d) => eml.push([d.suggestedFilename(), readFileSync(await d.path(), "utf8")]));
  await prod.fill("#pesquisa-fornecedor", "nórte cab"); // pesquisa sem acentos nem ordem
  assert(await prod.locator("details input[type=checkbox]").count() === 1, "pesquisa não filtrou");
  await prod.click("label:has-text('Cabos Norte')");
  await prod.fill("#pesquisa-fornecedor", "sul"); await prod.click("button:has-text('Ver nos outros tipos')"); await prod.click("label:has-text('Cabos Sul')");
  await foto(prod, "pedir-propostas");
  await prod.click("button:has-text('Registar pedidos')"); await prod.waitForSelector("th:has-text('Cabos Sul')");
  for (let i = 0; i < 40 && eml.length < 2; i++) await prod.waitForTimeout(200);
  assert(eml.length === 2, `${eml.length} rascunhos`);
  const e1 = eml.map((x) => x[1]).find((x) => /^To: a@a.pt/m.test(x));
  assert(e1 && /^X-Unsent: 1/m.test(e1) && /text\/html/.test(e1), "rascunho sem destinatário ou sem X-Unsent");
  assert(/filename="?Proposta_IE200_CAB\.xlsx/.test(e1), "rascunho sem o modelo Excel em anexo");
  const b64 = e1.split(/filename="?Proposta_IE200_CAB\.xlsx"?/).pop().split(/\r?\n\r?\n/)[1].split(/\r?\n--/)[0];
  assert(Buffer.from(b64, "base64").subarray(0, 2).toString() === "PK", "anexo não é um Excel");
  await (await admin.goto(`${BASE}/emails-padrao`)); await admin.fill("[name=assunto]", "Consulta {familia} {obra}"); await admin.click("button:has-text('Guardar email')"); await ok(admin, "Email guardado.");
  const [pn] = await db`select id from propostas_fornecedor where mapa_id = ${mapa} and fornecedor_id = ${f1.id}`;
  const r = await prod.request.get(`${BASE}/mapas/${mapa}/pedido/${pn.id}`);
  assert(/^Subject: .*Consulta/m.test(await r.text()), "não usa o email padrão alterado");
  assert(!(await (await colab.request.get(`${BASE}/mapas/${mapa}/pedido/${pn.id}`)).text()).includes("X-Unsent"), "colaborador sem permissão tirou o email");
  // Excel do fornecedor: escolhe-se de quem é e os preços entram sozinhos
  await prod.goto(`${BASE}/mapas/${mapa}`);
  const ls = await db`select artigo, descricao, quantidade::float8 q from mapa_linhas where mapa_id = ${mapa} order by ordem`;
  await prod.setInputFiles("[aria-label='Proposta a ler']", { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(`Artigo;Descrição;Qt;Preço unit.\n${ls.map((l, i) => `${l.artigo};${l.descricao};${l.q};${["1,40", "4,50"][i]}`).join("\n")}\n`) });
  await ok(prod, "Escolha acima o fornecedor"); await prod.selectOption("#proposta-fornecedor", { label: "Cabos Norte" });
  assert(await prod.locator("input[name^=p_]").nth(1).inputValue() === "4,5", "Excel não preencheu");
  // Modelo do mapa: descarrega-se, preenche-se o preço e volta a entrar
  assert(await prod.locator("a:has-text('Descarregar modelo Excel')").getAttribute("href") === `/mapas/${mapa}/modelo`, "sem botão do modelo");
  const mod = await prod.request.get(`${BASE}/mapas/${mapa}/modelo`);
  assert(mod.status() === 200 && (await mod.body()).subarray(0, 2).toString() === "PK" && /Proposta_IE200_CAB\.xlsx/.test(mod.headers()["content-disposition"]), "modelo do mapa");
  assert((await (await colab.request.get(`${BASE}/mapas/${mapa}/modelo`)).body()).subarray(0, 2).toString() !== "PK", "colaborador sem permissão tirou o modelo");
  await prod.goto(`${BASE}/documentos-emitidos/novo`);
  const md = await prod.request.get(BASE + await prod.locator("a:has-text('Descarregar modelo Excel')").getAttribute("href"));
  assert((await md.body()).subarray(0, 2).toString() === "PK", "modelo de Documentos");
  // PDF: o fornecedor é reconhecido e nada é gravado sem Guardar
  await prod.goto(`${BASE}/mapas/${mapa}`);
  await prod.setInputFiles("[aria-label='Proposta a ler']", { name: "p.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste") });
  await ok(prod, "Preços encontrados para 2 de 2"); await ok(prod, "Proposta de Cabos Sul");
  assert(await prod.locator("input[name^=p_]").first().inputValue() === "1,3", "PDF não preencheu");
  assert(!(await db`select 1 from proposta_precos`).length, "gravou sem confirmar");
  await foto(prod, "proposta-lida");
  for (const [nome, precos] of [["Cabos Norte", ["1,40", "4,50"]], ["Cabos Sul", ["1,30", "4,80"]]]) {
    await prod.locator(`th:has-text('${nome}') a:has-text('preços')`).click(); await ok(prod, `Proposta de ${nome}`);
    for (const [i, v] of precos.entries()) await prod.locator("input[name^=p_]").nth(i).fill(v);
    await prod.click("button:has-text('Guardar proposta')"); await ok(prod, "Proposta guardada.");
  }
  await prod.goto(`${BASE}/mapas/${mapa}`);
  assert((await prod.locator("#proposta_id option:checked").textContent()).includes("Cabos Norte"), "não sugere a mais barata");
  await foto(prod, "mapa");
  await prod.click("button:text-is('Adjudicar')"); await prod.waitForSelector("text=Adjudicado a Cabos Norte");
  await prod.goto(`${BASE}/mapas?obra=${obra}`);
  assert((await prod.locator("tbody tr:has-text('Cabos Norte')").textContent()).includes("365,00"), "listagem sem o valor adjudicado"); await foto(prod, "mapas-lista");
  assert(!(await prod.locator("tr:has-text('Cabos Norte') button:text-is('Eliminar')").count()), "deixa eliminar um mapa adjudicado");
  await prod.goto(`${BASE}/compras?ver=mapas`);
  const t = (await prod.locator("tr:has-text('Cabos Norte')").textContent()).replace(/\s/g, " ");
  assert(t.includes("365,00") && t.includes("35,00") && t.includes("-5,00"), t);
  await foto(prod, "compras");
});

await teste("Criar a encomenda a partir do mapa; depois não se anula a adjudicação", async () => {
  await prod.goto(`${BASE}/mapas/${mapa}`); await prod.click("button:has-text('Criar encomenda')");
  await prod.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/); await ok(prod, "ENC IE200/0001");
  assert(await prod.locator("td:has-text('Cabo XG 5G6')").count(), "sem linhas");
  await prod.goto(`${BASE}/mapas/${mapa}`); await prod.click("button:has-text('Anular adjudicação')"); await prod.click("button:has-text('Sim, anular')"); await ok(prod, "anule-a primeiro");
});

await teste("Documentos: só requisições, encomendas e faturas de compra", async () => {
  await prod.goto(`${BASE}/documentos-emitidos/novo`);
  const t = (await prod.locator("#tipo_documento_id option").allTextContents()).join("|");
  assert(/REQ/.test(t) && /ENC/.test(t) && /FF · Fatura de compra/.test(t) && !/PC ·|GR ·/.test(t), t);
});

await teste("Bobines: registar, transferir, âmbito do encarregado e devolver", async () => {
  const [o2] = await db`insert into obras (codigo, nome, estado, encarregado_id) values ('IE201', 'Obra do Encarregado', 'em_curso', ${ENC}) returning id`;
  await prod.goto(`${BASE}/bobines/nova`);
  await prod.selectOption("#obra_id", obra); await prod.fill("#matricula", "bob-01"); await prod.selectOption("#fornecedor_id", f1.id); await prod.fill("#data_entrada", "2026-12-01");
  await prod.selectOption("#doc_tipo", "guia_remessa"); await prod.fill("#doc_numero", "GR 55"); await prod.click("button:has-text('Registar bobine')");
  await prod.waitForURL(/\/bobines\/[0-9a-f-]{36}$/); const id = prod.url().split("/").pop();
  assert((await enc.goto(`${BASE}/bobines/${id}`)).status() === 404, "encarregado vê bobine de outra obra");
  await prod.selectOption("#para", o2.id); await prod.click("button:has-text('Transferir')"); await prod.waitForSelector("li:has-text('IE200 para IE201')");
  await enc.goto(`${BASE}/bobines`); await enc.waitForSelector("a:has-text('BOB-01')");
  assert((await enc.locator("h1").textContent()).includes("Bobines das minhas obras"), "título");
  await enc.click("a:has-text('BOB-01')"); await enc.fill("#doc_saida", "GT 9"); await enc.click("button:has-text('Registar devolução')"); await enc.click("button:has-text('Sim, registar')");
  await enc.waitForSelector("text=Devolvida");
  await prod.goto(`${BASE}/bobines?estado=devolvidas`);
  const t = await prod.locator("tr:has-text('BOB-01')").textContent();
  for (const x of ["Cabos Norte", "IE201", "01/12/2026", "Guia de remessa GR 55", "GT 9"]) assert(t.includes(x), `${x}: ${t}`);
  await foto(prod, "bobines");
  await colab.goto(`${BASE}/bobines`); assert(!colab.url().endsWith("/bobines"), "colaborador entrou nas bobines");
});

await teste("Faturação: auto enviado e aprovado; Análise soma por mês e ano", async () => {
  await prod.goto(`${BASE}/faturacao?ver=autos&ano=2026`); await abrir(prod, "Registar auto");
  await prod.selectOption("#o-novo", obra); await prod.fill("#n-novo", "1"); await prod.fill("#m-novo", "2026-11"); await prod.fill("#e-novo", "3000"); await prod.fill("#de-novo", "2026-11-30");
  await prod.fill("#a-novo", "2800"); await prod.click("button:has-text('Registar auto')"); await ok(prod, "em conjunto");
  await prod.fill("#da-novo", "2026-12-05"); await prod.click("button:has-text('Registar auto')"); await ok(prod, "Auto guardado.");
  await prod.waitForSelector("tr:has-text('novembro de 2026')"); await foto(prod, "faturacao");
  await db`update documentos set estado = 'fechado' where obra_id = ${obra}`;
  // Sem fatura de venda, o auto aprovado aparece na Análise pelo valor aprovado; o enviado não entra.
  for (const [u, l] of [["analise?vista=periodo&ano=2026", "novembro"], ["analise?vista=anual", "2026"], ["analise?ano=2026", "IE200"]]) {
    await prod.goto(`${BASE}/${u}`); const t = (await prod.locator(`tbody tr:has-text('${l}')`).first().textContent()).replace(/\s/g, " ");
    assert(/2 ?800,00/.test(t) && !/3 ?000,00/.test(t), t);
  }
  const t = (await prod.locator("tbody tr:has-text('IE200')").textContent()).replace(/\s/g, " ");
  assert(t.includes("365,00"), `encomenda sem fatura: ${t}`);
  await prod.goto(`${BASE}/analise?ano=2026`); await foto(prod, "analise");
});

await teste("Empresas: subempreiteiro com trabalhadores, viaturas e ferramentas dentro", async () => {
  const [sub] = await db`insert into empresas (nome, nif, e_subempreiteiro) values ('Sub Fluxo Lda', '509442013', true) returning id`;
  await db`update colaboradores set empresa_id = ${sub.id} where id = ${COL}`;
  await prod.goto(`${BASE}/subempreiteiros`); assert(prod.url().endsWith("/empresas"), "link antigo");
  await prod.click("summary:has-text('Sub Fluxo Lda')");
  const t = await prod.locator("details:has-text('Sub Fluxo Lda') tr:has-text('Colab Teste')").textContent();
  assert(t.includes("Sim · ") && t.includes("AA-00-BB") && t.includes("1"), t);
  await foto(prod, "empresas");
  await prod.goto(`${BASE}/empresas?q=colab teste`); assert(await prod.locator("details.cartao").count() === 1, "pesquisa por trabalhador");
});

await teste("Documentação: obrigatórios em falta de obra, subempreiteiro e trabalhador; registar resolve", async () => {
  await db`insert into tipos_documento (codigo, nome, aplica_a, tem_validade, obrigatorio) values ('pss_t', 'PSS de teste', 'obra', false, true) on conflict (codigo) do nothing`;
  await prod.goto(`${BASE}/documentos?estado=em_falta&de=obra`);
  const linha = prod.locator("tr:has-text('IE200'):has-text('PSS de teste')"); assert(await linha.count() === 1, "obra em falta não aparece");
  await foto(prod, "documentacao");
  await prod.click("summary:has-text('Registar sem ficheiro')");
  await prod.selectOption("#d-dono", `obra:${obra}`); await prod.selectOption("#d-tipo", "pss_t"); await prod.click("button:has-text('Registar documento')"); await ok(prod, "Documento registado.");
  await prod.goto(`${BASE}/documentos?estado=em_falta`); assert(await linha.count() === 0, "continua em falta");
  assert(await prod.locator("tr:has-text('Sub Fluxo Lda')").count() > 0, "subempreiteiro em falta não aparece");
});

await teste("QR code: abre a ficha pelo código e respeita o que a pessoa pode ver", async () => {
  const procurar = async (p, c) => { await p.goto(`${BASE}/ler-qr`); await p.fill("input[name=codigo]", c); await p.click("button:has-text('Procurar')"); };
  await procurar(prod, "f001"); await prod.waitForURL(/\/ferramentas\/aaaaaaaa.*a1$/);
  await procurar(prod, "aa00bb"); await prod.waitForURL(/\/viaturas\/bbbbbbbb.*b1$/);
  await procurar(prod, `${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2`); await prod.waitForURL(/\/viaturas\/bbbbbbbb.*b2$/);
  await procurar(colab, "F002"); await ok(colab, "Não encontrei nenhuma");
  await procurar(colab, "F001"); await colab.waitForURL(/\/ferramentas\/aaaaaaaa.*a1$/);
  await prod.goto(`${BASE}/etiquetas/ferramentas`); assert(await prod.locator("li svg").count() === 3, "etiquetas"); await foto(prod, "etiquetas");
  assert((await colab.goto(`${BASE}/etiquetas/ferramentas?id=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2`)).status() === 404, "etiqueta de outro");
});

await teste("QR code: a câmara lê a etiqueta", async () => {
  // Troca a câmara por um canvas com o QR da ferramenta F001.
  const QR = (await import("qrcode")).default;
  const url = await QR.toDataURL(`${BASE}/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1`, { width: 400, margin: 4 });
  await prod.addInitScript((src) => {
    const falsa = async () => {
      const c = document.createElement("canvas"); c.width = c.height = 400; const x = c.getContext("2d"); const i = new Image(); i.src = src; await i.decode();
      setInterval(() => x.drawImage(i, 0, 0), 50); return c.captureStream(20);
    };
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: falsa }, configurable: true });
  }, url);
  await prod.goto(`${BASE}/ler-qr`); await prod.click("button:has-text('Abrir câmara')"); await prod.waitForURL(/\/ferramentas\/aaaaaaaa.*a1$/);
});

await teste("Níveis de Acesso: lista todas as páginas e tirar uma esconde-a do menu", async () => {
  await admin.goto(`${BASE}/niveis-acesso?perfil=ENCARREGADO`); await foto(admin, "niveis");
  assert(await admin.locator("tr:has(input[name=itens])").count() === 34, `páginas no menu: ${await admin.locator("tr:has(input[name=itens])").count()}`);
  for (const t of ["Fora do menu", "Trabalhadores", "Custos e margem por obra"]) await admin.waitForSelector(`td:has-text('${t}')`);
  await admin.uncheck("input[aria-label='Controlo de Bobines no menu']"); await admin.click("button:has-text('Guardar acessos')"); await ok(admin, "Acessos de Encarregado guardados.");
  await enc.goto(`${BASE}/obras`); assert(!(await enc.locator("a[href='/bobines']").count()), "ainda no menu");
  const [outros] = await db`select perfis from menu_itens where pagina = 'bobines'`; assert(outros.perfis.includes("PRODUCAO") && !outros.perfis.includes("ENCARREGADO"), JSON.stringify(outros));
});

await teste("Níveis de Acesso: permissões por página, sem mexer nas outras do mesmo grupo", async () => {
  const antes = await db`select modulo, acao, ambito from permissoes where perfil_codigo = 'PRODUCAO' and modulo not in ('encomendas', 'requisicoes') order by 1, 2`;
  const guardar = async (msg) => { await admin.click("button:has-text('Guardar acessos')"); await ok(admin, msg); };
  await admin.goto(`${BASE}/niveis-acesso?perfil=PRODUCAO`); await foto(admin, "niveis-producao");
  await admin.selectOption("select[aria-label='Artigos: Ver']", ""); await guardar("«Artigos» tem permissões sem «Ver»");
  for (const a of ["Criar", "Editar"]) await admin.selectOption(`select[aria-label='Artigos: ${a}']`, "");
  await admin.selectOption("select[aria-label='Fornecedores: Criar']", ""); await guardar("Acessos de Produção guardados.");
  await prod.goto(`${BASE}/artigos`); assert(!prod.url().endsWith("/artigos"), "ainda abre Artigos");
  await prod.goto(`${BASE}/fornecedores`); assert(prod.url().endsWith("/fornecedores"), "perdeu Fornecedores");
  await prod.goto(`${BASE}/fornecedores/novo`); assert(!prod.url().endsWith("/novo"), "ainda cria fornecedores");
  await prod.goto(`${BASE}/familias`); assert(prod.url().endsWith("/familias"), "perdeu Famílias");
  await admin.goto(`${BASE}/niveis-acesso?perfil=PRODUCAO`);
  for (const a of ["Artigos: Ver", "Artigos: Criar", "Artigos: Editar", "Fornecedores: Criar"]) await admin.selectOption(`select[aria-label='${a}']`, "todos");
  await guardar("Acessos de Produção guardados.");
  const depois = await db`select modulo, acao, ambito from permissoes where perfil_codigo = 'PRODUCAO' and modulo not in ('encomendas', 'requisicoes') order by 1, 2`;
  const usadas = (l) => JSON.stringify(l.filter((x) => depois.some((d) => d.modulo === x.modulo && d.acao === x.acao)));
  assert(usadas(antes) === JSON.stringify(depois), `mudou outras permissões: ${JSON.stringify(depois)}`);
});

await teste("Níveis de Acesso: ligar, desligar e limitar um tipo de documento", async () => {
  const [enco] = await db`select id from conf_documentos where codigo = 'ENC'`;
  const [doc] = await db`select id from documentos where tipo_documento_id = ${enco.id} limit 1`;
  assert(doc, "falta uma encomenda para o teste");
  const abrir = () => admin.goto(`${BASE}/niveis-acesso?perfil=PRODUCAO`);
  const guardar = async () => { await admin.click("button:has-text('Guardar acessos')"); await ok(admin, "Acessos de Produção guardados."); };
  const opcoes = async () => { await prod.goto(`${BASE}/documentos-emitidos/novo`); return (await prod.locator("option").allTextContents()).join("|"); };
  const linha = "tr[data-tipo='ENC']";
  assert(/encomenda/i.test(await opcoes()), "a produção devia criar encomendas");
  await abrir(); await admin.uncheck(`${linha} input[name=tipos]`); await guardar();
  assert(!/nota de encomenda/i.test(await opcoes()), "ainda cria encomendas");
  assert((await prod.goto(`${BASE}/documentos-emitidos/${doc.id}`)).status() === 404 || !prod.url().includes(doc.id), "ainda abre a encomenda");
  await prod.goto(`${BASE}/documentos-emitidos`); const nums = await prod.locator("tbody td:first-child").allTextContents(); assert(nums.length && !nums.some((n) => n.startsWith("ENC ")), `lista: ${nums.join(", ")} | ${(await prod.locator("td").allTextContents()).filter((x) => /enc /i.test(x)).join(" / ")}`);
  await abrir(); await admin.check(`${linha} input[name=tipos]`); await admin.selectOption(`${linha} select[name$='.criar']`, ""); await guardar();
  assert(!/nota de encomenda/i.test(await opcoes()), "cria sem permissão");
  await prod.goto(`${BASE}/documentos-emitidos/${doc.id}`); await prod.waitForSelector("text=ENC ");
  await abrir(); await admin.selectOption(`${linha} select[name$='.criar']`, "todos"); await guardar();
  assert(/encomenda/i.test(await opcoes()), "não voltou a criar");
});

await teste("Histórico do COMPRAS: importar, repetir sem duplicar, anulados fora dos totais e só o administrador importa", async () => {
  await prod.goto(`${BASE}/compras/importar`); assert(!(await prod.locator("#ficheiro").count()), "a produção consegue importar");
  await admin.goto(`${BASE}/compras/importar`);
  await admin.setInputFiles("#ficheiro", "testes/orcamento.xlsx"); await admin.click("button:text-is('Importar')"); await ok(admin, "Não encontrei os cabeçalhos");
  for (const novas of [3, 0]) {
    await admin.goto(`${BASE}/compras/importar`);
    await admin.setInputFiles("#ficheiro", "testes/compras-historico.xlsx"); await admin.click("button:text-is('Importar')");
    await ok(admin, `3 linhas importadas (1 sem valores ficaram de fora). Obras criadas: ${novas}. Fornecedor reconhecido em 2 de 3`);
  }
  const [h] = await db`select id from obras where codigo = 'IE901'`;
  await prod.goto(`${BASE}/compras?ver=mapas&obra=${h.id}`);
  assert(await prod.locator("tbody tr:has-text('histórico')").count() === 2, "linhas do histórico");
  const pe = (await prod.locator("tfoot").textContent()).replace(/\s/g, " ");
  assert(pe.includes("1500,00") || pe.includes("1 500,00") || pe.includes("1.500,00"), pe); assert(pe.includes("110,00"), pe);
  await prod.goto(`${BASE}/compras?ver=mapas&q=Subobra`); assert(await prod.locator("tr.line-through").count() === 1 && (await prod.locator("tfoot").textContent()).includes("Total (0)"), "anulado conta");
  // Os secos sem data só entram em Todos os anos.
  const [s] = await db`select coalesce(sum(seco) filter (where data is not null and extract(year from data) = 2024), 0)::float8 as ano, sum(seco)::float8 as total from compras_historico where obra_id = ${h.id} and not anulado`;
  for (const [ano, v] of [["2024", s.ano], ["todos", s.total]]) {
    await prod.goto(`${BASE}/compras?ano=${ano}&obra=${h.id}`); const a = (await prod.locator("table").first().locator("tfoot td").last().textContent()).replace(/[^\d,]/g, "");
    assert(a === (v ? v.toFixed(2).replace(".", ",") : ""), `secos ${ano}: ${a} em vez de ${v}`);
  }
  await prod.goto(`${BASE}/compras?ver=mapas`); await foto(prod, "compras-historico");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
