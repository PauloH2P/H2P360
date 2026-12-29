#!/usr/bin/env node
// Testes das tabelas auxiliares (migração 0017): unidades, famílias, artigos (marca, preços), moradas, configurações, obra (código postal).
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 node testes/tabelas-e2e.mjs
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
const ok = async (p, texto) => p.waitForSelector(`text=${texto}`, { timeout: 8000 });
await db`truncate limites_pedidos`.catch(() => {});
const admin = await sessao("admin@teste.pt");
const prod = await sessao("producao@teste.pt");
const colab = await sessao("colab@teste.pt");

await teste("Unidade nova aparece no formulário do artigo", async () => {
  await prod.goto(`${BASE}/unidades-medida`);
  const nova = prod.locator("form").last();
  await nova.locator("input[name=codigo]").fill("pal"); await nova.locator("input[name=designacao]").fill("Palete");
  await nova.locator("button").click(); await ok(prod, "Unidade guardada.");
  await prod.goto(`${BASE}/artigos/novo`);
  assert(await prod.locator("#unidade option[value=pal]").count() === 1, "pal não aparece");
});

await teste("Família inativa só aparece no filtro Inativas", async () => {
  await prod.goto(`${BASE}/familias`);
  const nova = prod.locator("form").last();
  await nova.locator("input[name=codigo]").fill("ZZT"); await nova.locator("input[name=nome]").fill("Família de teste");
  await nova.locator("button").click(); await ok(prod, "Família guardada.");
  await db`update familias set ativa = false where codigo = 'ZZT'`;
  await prod.goto(`${BASE}/familias`);
  assert(!(await prod.content()).includes("Família de teste"), "inativa nas ativas");
  await prod.goto(`${BASE}/familias?estado=inativos`);
  assert((await prod.content()).includes("Família de teste"), "não aparece nas inativas");
});

let artId;
await teste("Artigo com marca e preços 1 a 3, filtro de inativos", async () => {
  await prod.goto(`${BASE}/artigos/novo`);
  await prod.fill("#referencia", "TAB-001"); await prod.fill("#designacao", "Artigo tabelas"); await prod.selectOption("#unidade", "pal");
  await prod.fill("#marca", "Legrand"); await prod.fill("#preco1", "12,5"); await prod.fill("#preco3", "abc");
  await prod.click("button:has-text('Guardar')"); await ok(prod, "Preço 3");
  await prod.fill("#preco3", "9,99"); await prod.click("button:has-text('Guardar')");
  await prod.waitForURL(/\/artigos\/[0-9a-f-]{36}$/);
  artId = prod.url().split("/").pop();
  const [a] = await db`select marca, preco1::float8 p1, preco3::float8 p3, unidade from artigos where id = ${artId}`;
  assert(a.marca === "Legrand" && a.p1 === 12.5 && a.p3 === 9.99 && a.unidade === "pal", JSON.stringify(a));
  await prod.goto(`${BASE}/artigos?q=Legrand`);
  assert((await prod.content()).includes("TAB-001"), "pesquisa por marca");
  await db`update artigos set ativo = false where id = ${artId}`;
  await prod.goto(`${BASE}/artigos?q=TAB-001`);
  assert(!(await prod.content()).includes("Artigo tabelas"), "inativo nos ativos");
  await prod.goto(`${BASE}/artigos?q=TAB-001&estado=todos`);
  assert((await prod.content()).includes("Artigo tabelas"), "não aparece em todos");
});

await teste("Unidade em uso não se apaga (a BD recusa)", async () => {
  const r = await db`delete from unidades_medida where codigo = 'pal'`.then(() => "apagou", (e) => e.code);
  assert(r === "23503", r);
});

await teste("Morada de descarga: validação, criação e filtro", async () => {
  await prod.goto(`${BASE}/moradas/nova`);
  await prod.fill("#m-descricao", "Armazém Teste"); await prod.fill("#m-codigo_postal", "4000");
  await prod.click("button:has-text('Criar morada')"); await ok(prod, "Código postal: 0000-000.");
  await prod.fill("#m-codigo_postal", "4000-123"); await prod.fill("#m-localidade", "Porto"); await prod.fill("#m-contacto", "Sr. Silva");
  await prod.click("button:has-text('Criar morada')"); await prod.waitForURL(/\/moradas\/[0-9a-f-]{36}$/);
  const [m] = await db`select codigo_pais, pais, ativo from moradas_carga_descarga where descricao = 'Armazém Teste'`;
  assert(m.codigo_pais === "PT" && m.pais === "Portugal" && m.ativo, JSON.stringify(m));
  await prod.goto(`${BASE}/moradas?q=Silva`);
  assert((await prod.content()).includes("Armazém Teste"), "pesquisa por contacto");
});

await teste("Colaborador não vê moradas nem configurações", async () => {
  for (const u of ["/moradas", "/configuracoes", "/unidades-medida"]) {
    await colab.goto(`${BASE}${u}`);
    assert(!colab.url().endsWith(u) || (await colab.content()).includes("Sem acesso"), `${u} aberto ao colaborador`);
  }
});

await teste("Configurações: pasta visível, chave NIF.PT nunca volta ao browser", async () => {
  await prod.goto(`${BASE}/configuracoes`);
  assert(!prod.url().endsWith("/configuracoes") || (await prod.content()).includes("Sem acesso"), "produção abriu configurações");
  await admin.goto(`${BASE}/configuracoes`);
  await admin.fill("#c-pasta_obras", "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados/2_PRODUCAO/2.1_IE");
  await admin.locator("form:has(#c-pasta_obras) button").first().click(); await ok(admin, "Guardada.");
  await admin.fill("#c-nifpt_api_key", "segredo-12345");
  await admin.locator("form:has(#c-nifpt_api_key) button").first().click(); await ok(admin, "Guardada.");
  await admin.reload();
  const html = await admin.content();
  assert(html.includes("2_PRODUCAO/2.1_IE"), "pasta não aparece");
  assert(!html.includes("segredo-12345"), "a chave aparece no browser");
  assert(html.includes("definida"), "não diz que está definida");
  const [c] = await db`select valor from configuracoes where chave = 'nifpt_api_key'`;
  assert(c.valor === "segredo-12345", "não guardou");
  await admin.locator("form:has(#c-nifpt_api_key) button:has-text('Remover')").click(); await ok(admin, "Removida.");
  const [c2] = await db`select valor from configuracoes where chave = 'nifpt_api_key'`;
  assert(c2.valor === null, "não removeu");
});

await teste("TOConline: credenciais guardadas, segredo fora do browser e teste de ligação que só lê", async () => {
  await admin.goto(`${BASE}/configuracoes`);
  const guardar = async (k, v, msg = "Guardada.") => {
    const f = admin.locator(`form:has(#c-toconline_${k})`);
    await admin.fill(`#c-toconline_${k}`, v); await f.locator("button").first().click(); await f.locator(`text=${msg}`).waitFor({ timeout: 8000 });
  };
  const testar = async (msg) => { await admin.click("button:has-text('Testar ligação ao TOConline')"); await ok(admin, msg); };
  await testar("Faltam dados do TOConline");
  await guardar("oauth_url", "https://toconline.pt.exemplo.com/oauth", "ser de toconline.pt");
  await guardar("client_id", "cliente-teste"); await guardar("client_secret", "errado");
  await guardar("oauth_url", "http://localhost:4012/oauth"); await guardar("api_url", "http://localhost:4012");
  await testar("O TOConline recusou o segredo");
  await guardar("client_secret", "segredo-toc");
  await testar("Séries de guias de transporte (GT): OBRAS26.");
  if (process.env.SHOTS) await admin.locator("section:has(#c-toconline_client_id)").screenshot({ path: `${process.env.SHOTS}/toconline.png` });
  await guardar("client_id", "outro"); await testar("não autorizou a ligação");
  await admin.reload();
  assert(!(await admin.content()).includes("segredo-toc"), "o segredo aparece no browser");
});

await teste("Obra guarda o código postal", async () => {
  await db`insert into empresas (nome, nif, e_cliente) values ('Cliente Tabelas SA', '503504564', true) on conflict do nothing`;
  await db`insert into obras (codigo, nome, estado, localidade, cliente_id, diretor_obra_id)
           select 'IE901', 'Obra tabelas', 'em_curso', 'Porto', (select id from empresas where nome = 'Cliente Tabelas SA'),
                  (select id from colaboradores where email = 'producao@teste.pt')
           on conflict (codigo) do nothing`;
  const [o] = await db`select id from obras where codigo = 'IE901'`;
  await prod.goto(`${BASE}/obras/${o.id}`);
  await prod.click("summary:has-text('Editar ficha da obra')");
  const campo = prod.locator("input[name=codigo_postal]");
  await campo.fill("1000-001"); await prod.locator("form:has(input[name=codigo_postal]) button:has-text('Guardar')").click();
  await prod.waitForTimeout(1500);
  const [r] = await db`select codigo_postal from obras where id = ${o.id}`;
  assert(r.codigo_postal === "1000-001", String(r.codigo_postal));
});

await browser.close(); await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
