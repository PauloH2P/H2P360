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
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: process.env.BD ?? "h2p360_teste" });
const SHOTS = process.env.SHOTS;
let falhas = 0;
async function teste(nome, fn) {
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/compras-e2e.mjs:\d+/g) || []).join(",")); }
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
// Pedidos de cotação e guias estão desligados de origem (migração 0020): ligam-se aqui para testar o circuito completo.
await db`update conf_documentos set ativo = true where codigo in ('PC', 'GR')`;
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

await teste("Tipos de fornecedor: vários na ficha, filtro e alteração de vários na lista", async () => {
  const [f] = await db`select id from fornecedores where nif = '501442600'`;
  const tipos = async (id) => (await db`select tipos from fornecedores where id = ${id}`)[0].tipos.join();
  await prod.goto(`${BASE}/fornecedores/${f.id}`);
  await prod.check("input[name=tipos][value=mao_obra]"); await prod.check("input[name=tipos][value=fse]");
  await prod.click("button:has-text('Guardar')"); await ok(prod, "Fornecedor atualizado.");
  assert(await tipos(f.id) === "fse,mao_obra", `ficha gravou ${await tipos(f.id)}`);
  await prod.reload(); assert(await prod.isChecked("input[name=tipos][value=fse]") && !(await prod.isChecked("input[name=tipos][value=material]")), "ficha não mostra os tipos");
  // Sem email: não se consegue guardar a ficha, mas dá para classificar na lista
  const [g] = await db`insert into fornecedores (nome) values ('Sem Email Lda') returning id`;
  await prod.goto(`${BASE}/fornecedores?tipo=sem`); await ok(prod, "Sem Email Lda");
  assert(!(await prod.locator("tbody >> text=Fornecedor Teste Lda").count()), "filtro Sem tipo mostra quem tem tipo");
  await prod.click("button:has-text('Acrescentar')"); await ok(prod, "Marque pelo menos um fornecedor");
  await prod.goto(`${BASE}/fornecedores`); await prod.check("input[aria-label='Marcar todos']");
  await prod.check("#marcar-tipos input[value=material]"); await prod.click("button:has-text('Acrescentar')"); await ok(prod, "fornecedores atualizados.");
  assert(await tipos(f.id) === "fse,material,mao_obra" && await tipos(g.id) === "material", "acrescentar em lote falhou");
  await prod.goto(`${BASE}/fornecedores?tipo=fse`); await ok(prod, "FSE, Material, Mão de Obra");
  assert(!(await prod.locator("text=Sem Email Lda").count()), "filtro FSE errado");
  if (SHOTS) { await prod.goto(`${BASE}/fornecedores`); await prod.screenshot({ path: `${SHOTS}/lista.png` }); await prod.goto(`${BASE}/fornecedores/${f.id}`); await prod.screenshot({ path: `${SHOTS}/ficha.png`, fullPage: true }); }
  await prod.goto(`${BASE}/fornecedores`); await prod.check("input[aria-label='Marcar Sem Email Lda']");
  await prod.check("#marcar-tipos input[value=material]"); await prod.click("button:has-text('Retirar')"); await ok(prod, "1 fornecedor atualizado.");
  assert(await tipos(g.id) === "" && await tipos(f.id) === "fse,material,mao_obra", "retirar em lote falhou");
  await db`delete from fornecedores where id = ${g.id}`;
});

// O novo documento grava-se com pelo menos uma linha: cria com uma linha provisória e tira-a logo, para os testes seguintes partirem de um documento vazio.
const novoDoc = async (p, tipo, obraId, fornecedor) => {
  await p.goto(`${BASE}/documentos-emitidos/novo?obra=${obraId}`);
  await p.selectOption("#tipo_documento_id", { label: tipo });
  if (fornecedor) await p.fill("#fornecedor", fornecedor);
  await p.fill("[aria-label='Designação da linha 1']", "Linha provisória"); await p.fill("[aria-label='Quantidade da linha 1']", "1");
  await p.click("button:has-text('Guardar documento')"); await p.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/);
  await p.click("button:has-text('Remover')"); await p.waitForSelector("text=Ainda sem linhas.");
  return p.url().split("/").pop();
};
const abrir = (p, titulo) => p.locator(`details:has(summary:has-text("${titulo}"))`).evaluate((e) => { e.open = true; });
const fechar = async (p) => { await p.click("button:has-text('Fechar documento')"); await p.click("button:has-text('Sim, fechar documento')"); };
let reqId;
await teste("Requisição: criar, linhas (artigo pela referência e texto livre), fechar", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  reqId = await novoDoc(prod, "REQ · Requisição de material", o.id);
  await ok(prod, "REQ IE117/0001");
  await fechar(prod); await ok(prod, "não tem linhas");
  await prod.fill("#l-referencia", "CAB-3G2,5"); await prod.fill("#l-quantidade", "100");
  await prod.click("button:has-text('Adicionar linha')"); await ok(prod, "Linha acrescentada.");
  await prod.waitForSelector("td:has-text('Cabo H07V 3G2,5')");
  await prod.fill("#l-referencia", ""); await prod.fill("#l-designacao", "Caixa de derivação"); await prod.fill("#l-quantidade", "4");
  await prod.click("button:has-text('Adicionar linha')"); await prod.waitForSelector("td:has-text('Caixa de derivação')");
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
});

let gtId;
await teste("Guia de transporte: da requisição, carga e hora obrigatórias, código da AT e impressão sem preços", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  await db`insert into moradas_carga_descarga (descricao, morada, codigo_postal, localidade) values ('Armazém GT', 'Rua do Armazém 1', '4700-001', 'Braga')`;
  await db`insert into moradas_carga_descarga (descricao, morada, codigo_postal, localidade, obra_id) values ('Estaleiro GT', 'Rua da Obra 2', '4000-001', 'Porto', ${o.id})`;
  await db`update empresas set nif = '501442600', morada = 'Sede H2P 3', codigo_postal = '4700-002', localidade = 'Braga' where e_propria`;
  await prod.goto(`${BASE}/documentos-emitidos/novo?obra=${o.id}&natureza=transporte`);
  await prod.fill("#morada_carga", "Armazém GT"); await prod.fill("#morada", "Estaleiro GT");
  await prod.fill("#inicio_transporte", "2020-01-01T08:30"); await prod.fill("#matricula", "aa-00-bb");
  await prod.fill("[aria-label='Designação da linha 1']", "Calha metálica"); await prod.fill("[aria-label='Quantidade da linha 1']", "6");
  await prod.click("button:has-text('Guardar documento')"); await ok(prod, "não pode ser antes da data da guia");
  await prod.fill("#inicio_transporte", "2099-01-02T08:30");
  await prod.click("button:has-text('Guardar documento')"); await prod.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/);
  gtId = prod.url().split("/").pop();
  await ok(prod, "GT 2026/0001");
  assert((await prod.inputValue("#inicio_transporte")) === "2099-01-02T08:30", "hora do transporte mudou");
  await prod.goto(`${BASE}/documentos-emitidos/${gtId}/imprimir`); await ok(prod, "Sem código da AT");
  await prod.goto(`${BASE}/documentos-emitidos/${gtId}`);
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  await prod.fill("#at_codigo", "cod!go"); await prod.click("button:has-text('Guardar código')"); await ok(prod, "Código da AT inválido");
  await prod.fill("#at_codigo", "12345 678901"); await prod.click("button:has-text('Guardar código')"); await prod.waitForSelector("strong:text-is('12345678901')");
  assert(!(await prod.locator("button:text-is('Reabrir')").count()), "guia com código da AT ainda se pode reabrir");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/guia-ficha.png`, fullPage: true });
  await prod.goto(`${BASE}/documentos-emitidos/${gtId}/imprimir`);
  const t = await prod.textContent("main");
  for (const x of ["Remetente", "Destinatário", "NIF: 501442600", "Armazém GT", "Rua do Armazém 1", "Estaleiro GT", "02/01/2099 às 08:30", "AA-00-BB", "12345678901", "Calha metálica"]) assert(t.includes(x), `falta na impressão: ${x}`);
  assert(!/Pr\. Unitário|Total Líquido|TOTAIS/.test(t) && !t.includes("Sem código da AT"), "impressão com preços ou aviso a mais");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/guia-impressa.png`, fullPage: true });
  await prod.goto(`${BASE}/documentos-emitidos?q=12345678901`); await ok(prod, "AT 12345678901");
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/guia-lista.png` });
});

await teste("Guia de transporte: duplicar não leva o código da AT nem a hora, e sem hora não fecha", async () => {
  await prod.goto(`${BASE}/documentos-emitidos/${gtId}`);
  await prod.click("button:text-is('Duplicar')"); await prod.click("button:has-text('Sim, duplicar')");
  await prod.waitForURL((u) => /[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(gtId));
  const [g] = await db`select inicio_transporte, at_codigo, matricula from guias_transporte where documento_id = ${prod.url().split("/").pop()}`;
  assert(g && !g.inicio_transporte && !g.at_codigo && g.matricula === "AA-00-BB", JSON.stringify(g));
  await fechar(prod); await ok(prod, "Falta a morada de carga ou o início do transporte.");
});

await teste("Encomenda: importar da requisição, editar desconto, remover linha, fechar", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  encId = await novoDoc(prod, "ENC · Nota de encomenda", o.id, "Fornecedor Teste Lda");
  await ok(prod, "ENC IE117/0001");
  await abrir(prod, "Importar linhas de outro documento");
  await prod.click("button:text-is('Importar linhas')"); await ok(prod, "2 linha(s) importada(s).");
  const cabo = prod.locator("tr:has-text('Cabo H07V 3G2,5')");
  await cabo.locator("summary:has-text('Editar')").click();
  await cabo.locator("input[name=desconto_pct]").fill("10"); await cabo.locator("button:has-text('Guardar')").click();
  await prod.waitForSelector("text=76,50 €");
  await prod.locator("tr:has-text('Caixa de derivação') button:has-text('Remover')").click();
  await prod.waitForSelector("tr:has-text('Caixa de derivação'):has(button:has-text('Remover'))", { state: "detached" });
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  // a requisição fica com a caixa pendente
  const [r] = await db`select count(*)::int n from documentos_linhas l join documentos_linhas_estado e on e.linha_id = l.id where l.documento_id = ${reqId} and l.quantidade > e.qtd_satisfeita`;
  assert(r.n === 1, `pendentes na requisição: ${r.n}`);
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/encomenda.png`, fullPage: true });
});

await teste("Guias: parcial e resto, pendente a zero, preço do artigo atualizado", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  await novoDoc(prod, "GR · Guia de receção", o.id, "Fornecedor Teste Lda");
  await abrir(prod, "Importar linhas de outro documento");
  await prod.locator("input[name^=q_]").first().fill("120");
  await prod.click("button:text-is('Importar linhas')"); await ok(prod, "só faltam 100");
  await prod.locator("input[name^=q_]").first().fill("40");
  await prod.click("button:text-is('Importar linhas')"); await ok(prod, "1 linha(s) importada(s).");
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  const [a] = await db`select preco_custo::float8 p from artigos where referencia = 'CAB-3G2,5'`;
  assert(a.p === 0.765, `preço ${a.p}`);
  await novoDoc(prod, "GR · Guia de receção", o.id, "Fornecedor Teste Lda");
  await abrir(prod, "Importar linhas de outro documento");
  await prod.click("button:text-is('Importar linhas')"); await ok(prod, "1 linha(s) importada(s).");
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  await prod.goto(`${BASE}/documentos-emitidos/${encId}`);
  await prod.waitForSelector("text=Documentos associados");
  assert(await prod.locator("text=→ destino").count() === 2, "a encomenda não mostra as 2 guias");
  const pend = await prod.locator("text=Linhas pendentes").locator("..").textContent();
  assert(pend.includes("0"), pend);
  // com destinos não se anula nem reabre
  assert(!(await prod.locator("button:has-text('Anular')").count()), "deixa anular com guias");
});

await teste("Fatura de fornecedor a partir das guias", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  await novoDoc(prod, "FF · Fatura de compra", o.id, "Fornecedor Teste Lda");
  await abrir(prod, "Importar linhas de outro documento");
  await prod.click("label:has-text('Agrupar linhas iguais')");
  await prod.click("button:text-is('Importar linhas')"); await ok(prod, "importada");
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  const [t] = await db`select t.total_liquido::float8 v from documentos d join documentos_totais t on t.documento_id = d.id join conf_documentos c on c.id = d.tipo_documento_id where c.codigo = 'FF'`;
  assert(t.v === 76.5, `fatura ${t.v}`);
});

await teste("Importar Excel (CSV) e duplicar", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  await novoDoc(prod, "PC · Pedido de cotação", o.id, "Fornecedor Teste Lda");
  await abrir(prod, "Importar linhas de um Excel");
  const csv = "Ref.;Designação;Qtd.;Un.;Preço\nCAB-3G2,5;Cabo;10;m;0,9\n;Calha 40x60;5;ml;\n";
  await prod.setInputFiles("#x-ficheiro", { name: "mapa.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await prod.click("button:has-text('Importar linhas XLS')"); await ok(prod, "2 linha(s) importada(s), 1 ligada(s) a artigos.");
  await prod.setInputFiles("#x-ficheiro", { name: "mapa.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("x") });
  await prod.click("button:has-text('Importar linhas XLS')"); await ok(prod, "Formato não suportado");
  await prod.click("button:has-text('Duplicar')"); await prod.click("button:has-text('Sim, duplicar')");
  await ok(prod, "PC 2026/0002");
  assert(await prod.locator("td:has-text('Calha 40x60')").count() === 1, "duplicado sem linhas");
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

await teste("Transformar: requisição em encomenda (só o pendente) e encomenda em fatura de compra", async () => {
  await prod.goto(`${BASE}/documentos-emitidos/${reqId}`);
  await prod.selectOption("#tr-fornecedor", { label: "Fornecedor Teste Lda" });
  if (SHOTS) await prod.screenshot({ path: `${SHOTS}/transformar.png` });
  await prod.click("button:has-text('Transformar em encomenda')");
  await prod.waitForURL((u) => /documentos-emitidos\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(reqId));
  await ok(prod, "ENC IE117/0002");
  const linha = prod.locator("tr:has-text('Caixa de derivação')");
  assert(await prod.locator("tr:has(button:text-is('Remover'))").count() === 1 && (await linha.textContent()).includes("REQ IE117/0001"), "devia trazer só a caixa pendente");
  await ok(prod, "Feche este documento para o transformar.");
  await linha.locator("summary:has-text('Editar')").click(); await linha.locator("input[name=preco_unitario]").fill("2,5"); await linha.locator("button:has-text('Guardar')").click();
  await linha.locator("text=10,00 €").first().waitFor();
  await fechar(prod); await prod.waitForSelector("h1 >> text=Fechado");
  await prod.click("button:has-text('Transformar em fatura de compra')");
  await ok(prod, "FF IE117/0002");
  await prod.goto(`${BASE}/documentos-emitidos/${reqId}`); await prod.waitForSelector("h1 >> text=Fechado");
  assert(!(await prod.locator("button:has-text('Transformar em')").count()), "requisição satisfeita ainda se transforma");
  const [n] = await db`select count(*)::int n from documentos d join conf_documentos c on c.id = d.tipo_documento_id where c.codigo = 'FF' and d.fornecedor_id is not null`;
  assert(n.n === 2, `faturas: ${n.n}`);
});

await teste("Lista, filtros e exportação de documentos", async () => {
  await prod.goto(`${BASE}/documentos-emitidos?natureza=encomenda`);
  await prod.locator("table >> text=ENC IE117/0001").waitFor();
  assert(!(await prod.locator("table >> text=REQ IE117/0001").count()), "filtro por natureza");
  const r = await prod.request.get(`${BASE}/documentos-emitidos/exportar?natureza=encomenda`);
  const csv = await r.text();
  assert(r.status() === 200 && csv.includes("ENC IE117/0001;") && csv.includes("76,50"), csv.slice(0, 200));
  await prod.goto(`${BASE}/documentos-emitidos/${encId}/imprimir`);
  await prod.waitForSelector("text=Nota de encomenda");
  const folha = await prod.textContent(".folha");
  for (const x of ["H2Plus Energy", "Fornecedor Teste Lda", "É obrigatório que a fatura contenha o número ENC IE117/0001", "financeiro@h2p.pt", "TOTAL DOCUMENTO", "76,50"]) assert(folha.includes(x), `falta na encomenda impressa: ${x}`);
  if (SHOTS) {
    await prod.screenshot({ path: `${SHOTS}/imprimir.png`, fullPage: true });
    await prod.goto(`${BASE}/documentos-emitidos`);
    await prod.setViewportSize({ width: 390, height: 800 });
    await prod.screenshot({ path: `${SHOTS}/documentos-telemovel.png`, fullPage: true });
    await prod.setViewportSize({ width: 1280, height: 800 });
  }
  const antigo = await prod.goto(`${BASE}/encomendas`);
  assert(prod.url().includes("/documentos-emitidos?natureza=encomenda"), `link antigo: ${prod.url()} ${antigo.status()}`);
});

await teste("Menu PRODUÇÃO mostra Clientes, Fornecedores, Obras, Mapa Comparativo e Documentos", async () => {
  await prod.goto(`${BASE}/documentos-emitidos`);
  for (const t of ["Clientes", "Fornecedores", "Obras", "Mapa Comparativo", "Documentos"]) assert(await prod.locator(`nav a:has-text('${t}')`).count(), `falta ${t}`);
});

const enc = await sessao("encarregado@teste.pt");
await teste("Encarregado: só os seus documentos, sem fornecedores nem custos", async () => {
  await enc.goto(`${BASE}/documentos-emitidos`);
  await enc.waitForSelector("h1:has-text('Documentos')");
  assert(!(await enc.locator("text=ENC IE117/0001").count()), "vê a encomenda da Produção");
  const r = await enc.goto(`${BASE}/documentos-emitidos/${encId}`);
  assert(r.status() === 404, `documento de outro: ${r.status()}`);
  await enc.goto(`${BASE}/fornecedores`); assert(!enc.url().includes("/fornecedores"), "entrou em fornecedores");
  await enc.goto(`${BASE}/custos`); assert(!enc.url().includes("/custos"), "entrou em custos");
  await enc.goto(`${BASE}/conf-documentos`); assert(!enc.url().includes("/conf-documentos"), "entrou em conf. documentos");
  const ex = await enc.request.get(`${BASE}/documentos-emitidos/exportar`, { maxRedirects: 0 });
  assert(ex.status() !== 200 || !(await ex.text()).includes("ENC IE117/0001"), "exportou documento de outro");
});

const colab = await sessao("colab@teste.pt");
await teste("Colaborador: cria a sua requisição numa obra onde está, não vê encomendas", async () => {
  const [o] = await db`select id from obras where codigo = 'IE117'`;
  const [c] = await db`select id from colaboradores where email = 'colab@teste.pt'`;
  await db`insert into obra_trabalhadores (obra_id, colaborador_id) values (${o.id}, ${c.id}) on conflict do nothing`;
  await colab.goto(`${BASE}/documentos-emitidos/novo`);
  const tipos = await colab.locator("#tipo_documento_id option").allTextContents();
  assert(tipos.length === 1 && tipos[0].includes("Requisição"), tipos.join(","));
  await colab.fill("#obra", "IE117 · Escola Teste");
  await colab.fill("[aria-label='Designação da linha 1']", "Luvas"); await colab.fill("[aria-label='Quantidade da linha 1']", "2");
  await colab.click("button:has-text('Guardar documento')"); await colab.waitForURL(/\/documentos-emitidos\/[0-9a-f-]{36}$/);
  await colab.waitForSelector("td:has-text('Luvas')");
  await colab.goto(`${BASE}/documentos-emitidos`);
  assert(!(await colab.locator("text=ENC IE117/0001").count()), "colaborador vê encomendas");
  assert(await colab.locator("table >> text=REQ IE117/0002").count() === 1, "não vê a sua requisição");
  const r = await colab.goto(`${BASE}/documentos-emitidos/${reqId}`);
  assert(r.status() === 404, `requisição de outro: ${r.status()}`);
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
