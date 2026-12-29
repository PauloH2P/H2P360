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
  await f.locator("input[name=nif]").fill("123456789");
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

await teste("Atribuição em QAS, Empresas: primeiro a empresa à obra, depois cada trabalhador; na obra só se vê", async () => {
  const erro = await db`insert into obra_trabalhadores (obra_id, colaborador_id) values (${obra.id}, ${trabId})`.catch((e) => e.message);
  assert(String(erro).includes("não está atribuído"), "a BD aceitou");
  await prod.goto(`${BASE}/empresas/${sub.id}`);
  await prod.selectOption("#obras #f-obra_id", obra.id); await prod.fill("#f-trabalhos", "AVAC"); await prod.fill("#f-valor_contratado", "1500");
  await prod.click("button:has-text('Atribuir empresa à obra')");
  const cartao = prod.locator("li[data-obra='IE200']"); await cartao.waitFor();
  assert(/AVAC · contratado 1\s?500,00/.test(await cartao.textContent()), await cartao.textContent());
  await cartao.locator("select").selectOption(trabId); await cartao.locator("input[name=funcao]").fill("Chefe de equipa");
  await cartao.locator("button:has-text('Atribuir trabalhador')").click(); await cartao.locator("li:has-text('Joaquim Sub')").waitFor();
  if (process.env.SHOTS) await prod.screenshot({ path: `${process.env.SHOTS}/afetacao.png`, fullPage: true });
  // Os da H2P entram diretamente, mesmo para quem não abre as fichas deles.
  const [h2p] = await db`select id from empresas where e_propria`;
  await prod.goto(`${BASE}/empresas/${h2p.id}`);
  await prod.selectOption("#obras #f-obra_id", obra.id); await prod.selectOption("#ot-nova", "22222222-2222-2222-2222-222222222222");
  await prod.locator("#obras form:has(#ot-nova) button").click(); await prod.locator("li[data-obra='IE200'] li:has-text('Colab Teste')").waitFor();
  const [n] = await db`select count(*)::int n from obra_trabalhadores where obra_id = ${obra.id}`; assert(n.n === 2, `${n.n} na obra`);
  await prod.goto(`${BASE}/obras/${obra.id}`);
  await ok(prod, "Joaquim Sub"); await ok(prod, "Chefe de equipa"); await ok(prod, "AVAC");
  assert(await prod.locator("button:has-text('Retirar'), button:has-text('Atribuir'), button:text-is('Juntar')").count() === 0, "ainda se atribui na obra");
});

const maisDias = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const [obraB] = await db`insert into obras (codigo, nome, estado) values ('IE211', 'Obra Vizinha', 'em_preparacao') returning id`;
await db`insert into obras (codigo, nome, estado) values ('IE212', 'Obra Acabada', 'concluida')`;
const SEG = "2027-01-04", COLAB = "22222222-2222-2222-2222-222222222222";
const cel = (codigo, dia) => prod.locator(`td[data-celula="${codigo}|${dia}"]`);
const plano = (quem) => db`select to_char(d.data, 'YYYY-MM-DD') as data, o.codigo from distribuicao_obras d join obras o on o.id = d.obra_id where d.colaborador_id = ${quem} order by 1, 2`;
/** Espera até a base de dados ficar como se quer. */
const ate = async (f, m) => { for (let i = 0; i < 40; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(m); };

await teste("Funcionários por Obra: submenu, semanas numeradas, obras ativas e pesquisa", async () => {
  await prod.goto(`${BASE}/obras`); await prod.click("a:has-text('Funcionários por Obra')");
  await prod.waitForURL(/\/distribuicao/);
  await prod.goto(`${BASE}/distribuicao?de=2027-01-06`);
  await ok(prod, "Semana 1"); await ok(prod, "Semana 2");
  const t = await prod.textContent("table");
  assert(t.includes("IE200") && t.includes("IE211") && !t.includes("IE212"), "obras erradas na grelha");
  assert(t.includes("Seg 04/01") && !t.includes("Sáb"), "dias errados");
  await prod.fill("input[type=search]", "joaquim"); await prod.waitForSelector("aside li:has-text('Joaquim Sub')");
  assert((await prod.locator("aside li").count()) === 1, "a pesquisa não filtrou");
  await prod.fill("input[type=search]", "");
});

await teste("Arrastar um funcionário para a obra ocupa a semana; mover o cartão leva a semana toda", async () => {
  await prod.locator("aside li button:has-text('Colab Teste')").dragTo(cel("IE200", maisDias(SEG, 2)));
  await ate(async () => (await plano(COLAB)).length === 5, "não gravou a semana");
  assert((await plano(COLAB)).every((x, i) => x.codigo === "IE200" && x.data === maisDias(SEG, i)), "dias errados");
  await prod.waitForSelector("aside li:has-text('Colab Teste'):has-text('5 d')");
  if (process.env.SHOTS) await prod.screenshot({ path: `${process.env.SHOTS}/distribuicao.png` });
  await prod.reload();
  await cel("IE200", SEG).locator("[draggable=true]").dragTo(cel("IE211", maisDias(SEG, 8)));
  await ate(async () => { const r = await plano(COLAB); return r.length === 5 && r.every((x, i) => x.codigo === "IE211" && x.data === maisDias(SEG, 7 + i)); }, "não moveu a semana");
  const [n] = await db`select count(*)::int n from obra_trabalhadores where obra_id = ${obraB.id} and colaborador_id = ${COLAB}`;
  assert(n.n === 1, "não ficou na equipa da obra");
});

await teste("Só o dia, sem arrastar: tocar no funcionário e no dia; duas obras no mesmo dia avisa; tirar", async () => {
  await prod.reload(); await prod.click("button:text-is('Só o dia')");
  await prod.click("aside li button:has-text('Colab Teste')");
  await prod.click(`button[aria-label='Pôr em IE200, Seg 11/01']`);
  await ate(async () => (await plano(COLAB)).length === 6, "não gravou o dia");
  await cel("IE200", "2027-01-11").locator("[aria-label='Em mais de uma obra neste dia']").waitFor();
  await prod.reload(); await prod.click("button:text-is('Só o dia')");
  await cel("IE200", "2027-01-11").locator("button[aria-label^='Tirar']").click();
  await ate(async () => (await plano(COLAB)).length === 5, "não tirou o dia");
  await prod.reload();
  await cel("IE211", "2027-01-12").locator("button[aria-label^='Tirar']").click();
  await ate(async () => !(await plano(COLAB)).length, "não tirou a semana");
});

await teste("Trabalhador de subempreiteiro só entra em obras da sua empresa; encarregado e colaborador não abrem a grelha", async () => {
  await prod.reload();
  await prod.locator("aside li button:has-text('Joaquim Sub')").dragTo(cel("IE211", SEG));
  await ok(prod, "não está atribuída à obra IE211"); assert(!(await plano(trabId)).length, "gravou na mesma");
  await prod.locator("aside li button:has-text('Joaquim Sub')").dragTo(cel("IE200", SEG));
  await ate(async () => (await plano(trabId)).length === 5, "não gravou na obra da empresa");
  await db`delete from distribuicao_obras`;
  // Vários escolhidos: arrastar um leva-os todos.
  await prod.reload();
  for (const n of ["Colab Teste", "Outro Colab"]) await prod.click(`aside li button:has-text('${n}')`);
  await ok(prod, "Colab Teste e Outro Colab");
  await prod.locator("aside li button:has-text('Outro Colab')").dragTo(cel("IE200", SEG));
  await ate(async () => (await plano(COLAB)).length === 5 && (await plano("44444444-4444-4444-4444-444444444444")).length === 5, "não gravou os dois");
  // A empresa inteira: um só cartão, atribui a empresa à obra e conta para os seus funcionários.
  const daEmpresa = () => db`select o.codigo from distribuicao_obras d join obras o on o.id = d.obra_id where d.empresa_id = ${sub.id}`;
  await prod.locator("aside button[title='Sub Teste Lda · Empresa inteira']").dragTo(cel("IE211", SEG));
  await ate(async () => (await daEmpresa()).length === 5, "não gravou a empresa");
  assert((await db`select 1 from obra_empresas where obra_id = ${obraB.id} and empresa_id = ${sub.id}`).length === 1, "empresa não atribuída à obra");
  await prod.waitForSelector("aside li:has-text('Joaquim Sub'):has-text('5 d')");
  await prod.reload();
  await cel("IE211", SEG).locator("button[aria-label='Ver os funcionários de Sub Teste Lda']").click();
  await cel("IE211", SEG).locator("li:has-text('Joaquim Sub')").waitFor();
  if (process.env.SHOTS) await prod.screenshot({ path: `${process.env.SHOTS}/distribuicao-cartoes.png` });
  await cel("IE211", SEG).locator("[draggable=true]").dragTo(cel("IE200", SEG));
  await ate(async () => { const r = await daEmpresa(); return r.length === 5 && r.every((x) => x.codigo === "IE200"); }, "não moveu a empresa");
  await db`delete from obra_empresas where obra_id = ${obraB.id}`;
  await db`delete from obra_trabalhadores where colaborador_id = '44444444-4444-4444-4444-444444444444'`; // os testes seguintes contam a equipa
  await db`delete from distribuicao_obras`;
  for (const e of ["encarregado@teste.pt", "colab@teste.pt"]) {
    const p = await sessao(e); await p.goto(`${BASE}/distribuicao`);
    assert(!new URL(p.url()).pathname.startsWith("/distribuicao"), `${e} abriu a grelha`); await p.context().close();
  }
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

// O n-ésimo dia útil antes de hoje (dias diferentes para n diferentes, seja qual for o dia da semana).
const diaUtil = (n) => { const d = new Date(); while (n > 0) { d.setDate(d.getDate() - 1); if (![0, 6].includes(d.getDay())) n--; } return d.toISOString().slice(0, 10); };

await teste("Folha diária da obra lança as horas da equipa de uma vez", async () => {
  const dia = diaUtil(3);
  await prod.goto(`${BASE}/horas/obra?obra=${obra.id}&data=${dia}`);
  await prod.fill(`input[name=n_${trabId}]`, "7"); await prod.fill(`input[name=x_${trabId}]`, "2");
  await prod.fill("input[name='n_22222222-2222-2222-2222-222222222222']", "8");
  await prod.click("button:has-text('Registar horas da equipa')"); await ok(prod, "2 trabalhadores, 17 h");
  const r = await db`select colaborador_id, (h_normal + h_extra)::float8 h, custo::float8 c from registos_horas where obra_id = ${obra.id} and data = ${dia} order by h`;
  assert(r.length === 2 && r[1].h === 9 && r[1].c === Math.round((7 + 2 * 1.38) * 20 * 100) / 100, JSON.stringify(r));
  await prod.goto(`${BASE}/horas/obra?obra=${obra.id}&data=${dia}`);
  await ok(prod, "já lançado (9 h)");
  // Voltar a gravar altera os registos; a zero, apaga-os.
  await prod.fill(`input[name=t_${trabId}]`, "1"); await prod.fill("input[name='n_22222222-2222-2222-2222-222222222222']", "0");
  await prod.click("button:has-text('Guardar horas da equipa')"); 
  await ate(async () => (await db`select 1 from registos_horas where obra_id = ${obra.id} and data = ${dia}`).length === 1, "não apagou quem ficou a zero");
  const [n] = await db`select h_normal::float8 a, h_extra::float8 b, h_noturna::float8 c, custo::float8 v from registos_horas where obra_id = ${obra.id} and data = ${dia}`;
  assert(n.a === 7 && n.b === 2 && n.c === 1 && n.v === Math.round((7 + 3 * 1.38) * 20 * 100) / 100, JSON.stringify(n));
});

await teste("Trabalhos a mais: só os aprovados somam ao valor da obra", async () => {
  await db`update obras set valor_adjudicado = 1000 where id = ${obra.id}`;
  await prod.goto(`${BASE}/obras/${obra.id}`);
  await prod.click("summary:has-text('Acrescentar trabalho a mais')");
  await prod.fill("#tm-descricao-novo", "Quadro extra"); await prod.fill("#tm-valor-novo", "250,50"); await prod.click("button:text-is('Acrescentar')");
  await prod.waitForSelector("td:has-text('TM 1')"); await prod.waitForSelector("td span:text-is('Por aprovar')");
  const kpi = () => prod.locator(".cartao:has(> div:text-is('Valor adjudicado'))").textContent().then((t) => t.replace(/\s/g, " "));
  assert(!(await kpi()).includes("1 250"), await kpi());
  await prod.click("summary:text-is('Editar')");
  const [tm] = await db`select id from obra_trabalhos_mais`;
  await prod.selectOption(`#tm-estado-${tm.id}`, "aprovado"); await prod.click("button:text-is('Guardar')");
  await prod.waitForSelector("text=de trabalhos a mais"); assert(/1 ?250,50/.test(await kpi()), await kpi());
  if (process.env.SHOTS) await prod.screenshot({ path: `${process.env.SHOTS}/trabalhos-mais.png`, fullPage: true });
  const enc = await sessao("encarregado@teste.pt"); await enc.goto(`${BASE}/obras/${obra.id}`);
  assert(!(await enc.locator("text=Trabalhos a mais").count()), "encarregado sem a obra vê os valores"); await enc.context().close();
});

await teste("Encarregado lança para a equipa da sua obra, mas não noutras", async () => {
  await db`update obras set encarregado_id = '55555555-5555-5555-5555-555555555555' where id = ${obra.id}`;
  await db`insert into obras (codigo, nome, estado) values ('IE201', 'Outra Obra', 'em_curso')`;
  const enc = await sessao("encarregado@teste.pt");
  await enc.goto(`${BASE}/horas/obra?obra=${obra.id}&data=${diaUtil(4)}`);
  await enc.fill(`input[name=n_${trabId}]`, "8"); await enc.fill("input[name='n_22222222-2222-2222-2222-222222222222']", "0");
  await enc.click("button:has-text('Registar horas da equipa')"); await ok(enc, "1 trabalhador, 8 h");
  const opcoes = await enc.locator("#fo-obra option").allTextContents();
  assert(opcoes.length === 1 && opcoes[0].startsWith("IE200"), `obras: ${opcoes}`);
  await enc.goto(`${BASE}/horas/calendario?pessoa=${trabId}&dia=${diaUtil(4)}`);
  await ok(enc, "Joaquim Sub (Sub Teste Lda) ·"); await ok(enc, "IE200");
  await enc.context().close();
});

await teste("Calendário mostra as horas do trabalhador por dia", async () => {
  const dia = diaUtil(3);
  await prod.goto(`${BASE}/horas/calendario?pessoa=${trabId}&mes=${dia.slice(0, 7)}`);
  const celula = prod.locator(`a[href*="dia=${dia}"]`);
  assert((await celula.textContent()).includes("7 + 2 + 1"), await celula.textContent());
  await celula.click(); await prod.waitForURL(new RegExp(`dia=${dia}`));
  await ok(prod, "Joaquim Sub (Sub Teste Lda) ·");
  assert(await prod.locator("#h-pessoa option:not([disabled])").count() === 1, "deveria ter só o trabalhador escolhido");
  if (process.env.SHOTS) await prod.screenshot({ path: `${process.env.SHOTS}/calendario.png`, fullPage: true });
  assert(await prod.inputValue("#h-h_normal") === "7" && await prod.inputValue("#h-h_extra") === "2", "o formulário não abre com o registo do dia");
  await prod.fill("#h-h_normal", "8"); await prod.click("button:has-text('Guardar alterações')");
  await prod.waitForSelector(`a[href*="dia=${dia}"]:has-text("8 + 2 + 1")`);
  assert((await db`select 1 from registos_horas where data = ${dia} and colaborador_id = ${trabId}`).length === 1, "duplicou o registo");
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
  await prod.click("summary:has-text('Registar sem ficheiro')");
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

await teste("Ficha do trabalhador: identificação, validades nos alertas, IBAN restrito e saída", async () => {
  await prod.goto(`${BASE}/colaboradores/${trabId}`);
  assert(await prod.locator("#fc-iban").count() === 0, "Produção vê o IBAN");
  await prod.fill("#fc-niss", "1234567890"); await prod.click("button:has-text('Gravar')"); await ok(prod, "11 algarismos");
  await prod.fill("#fc-niss", "12345678901");
  await prod.fill("#fc-tr_numero", "TR123"); await prod.fill("#fc-tr_validade", new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
  await prod.fill("#fc-nacionalidade", "Nepalesa"); await prod.check("input[name=hab_9ano]");
  await prod.click("button:has-text('Gravar')"); await ok(prod, "Trabalhador atualizado.");
  const [c] = await db`select niss, tr_numero, nacionalidade, hab_9ano, iban from colaboradores where id = ${trabId}`;
  assert(c.niss === "12345678901" && c.tr_numero === "TR123" && c.hab_9ano && c.iban === null, JSON.stringify(c));
  await prod.reload();
  await ok(prod, "N.º TR123");  // o título de residência aparece nos documentos, a expirar
  const falta = await prod.locator("p:has-text('Em falta ou expirados')").textContent().catch(() => "");
  assert(!String(falta).includes("Cartão de cidadão"), "o título de residência devia cumprir o CC obrigatório");
  const adm = await sessao("admin@teste.pt");
  await adm.goto(`${BASE}/colaboradores/${trabId}`);
  await adm.fill("#fc-iban", "PT50 0002 0123 1234 5678 9015 5"); await adm.click("button:has-text('Gravar')"); await ok(adm, "IBAN inválido.");
  await adm.fill("#fc-iban", "PT50 0002 0123 1234 5678 9015 4"); await adm.click("button:has-text('Gravar')"); await ok(adm, "Trabalhador atualizado.");
  const [i] = await db`select iban from colaboradores where id = ${trabId}`;
  assert(i.iban === "PT50000201231234567890154", i.iban);
  await adm.goto(`${BASE}/colaboradores?q=Joaquim`);
  await ok(adm, "TR123"); assert(await adm.locator("text=Colab Teste").count() === 0, "pesquisa não filtra");
  await adm.context().close();
});

await teste("Documento do subempreiteiro vai para documentos_subempreiteiro", async () => {
  await prod.goto(`${BASE}/empresas/${sub.id}`);
  await prod.click("summary:has-text('Registar sem ficheiro')");
  await prod.selectOption("#d-dono", `subempreiteiro:${sub.id}`);
  await prod.selectOption("#d-tipo", "seguro_at");
  await prod.fill("#f-data_validade", new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10));
  await prod.click("button:has-text('Registar documento')"); await ok(prod, "Documento registado.");
  const [d] = await db`select count(*)::int n from documentos_subempreiteiro where empresa_id = ${sub.id}`;
  assert(d.n === 1, "não gravou");
});

await teste("Retirar o subempreiteiro da obra retira os seus trabalhadores", async () => {
  await prod.goto(`${BASE}/empresas/${sub.id}`);
  const c = prod.locator("li[data-obra='IE200']"); await c.locator("button:has-text('Retirar')").first().click(); await c.waitFor({ state: "detached" });
  const r = await db`select colaborador_id from obra_trabalhadores where obra_id = ${obra.id}`;
  assert(r.length === 1 && r[0].colaborador_id === "22222222-2222-2222-2222-222222222222", `${r.length} na obra`);
});

await teste("Admin muda vários trabalhadores de empresa de uma vez", async () => {
  const adm = await sessao("admin@teste.pt");
  await adm.goto(`${BASE}/colaboradores`);
  await adm.check("input[aria-label='Marcar Outro Colab']"); await adm.check("input[aria-label='Marcar Encarregado Teste']");
  await adm.selectOption("#me-empresa", sub.id); await adm.click("button:has-text('Mudar empresa')");
  await ok(adm, "2 trabalhadores passam para Sub Teste Lda");
  const [n] = await db`select count(*)::int n from colaboradores where empresa_id = ${sub.id}`;
  assert(n.n === 3, `${n.n} no sub`);
  await adm.context().close();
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
