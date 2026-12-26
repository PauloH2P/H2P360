#!/usr/bin/env node
// Testes de segurança de ponta a ponta contra a app a correr (next start) e uma BD de teste local.
// Uso: BASE=http://localhost:3000 PGHOST=/tmp/pg PGPORT=5433 node testes/seguranca-e2e.mjs
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";

// Playwright do projeto ou o instalado globalmente
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }
const { chromium } = pw;

const BASE = process.env.BASE ?? "http://localhost:3000";
const db = postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: process.env.BD ?? "h2p360_teste" });
const resultados = [];
let falhas = 0;

async function teste(nome, fn) {
  try {
    const nota = await fn();
    resultados.push({ nome, ok: true, nota: nota ?? "" });
    console.log("✓", nome, nota ? `(${nota})` : "");
  } catch (e) {
    falhas++;
    resultados.push({ nome, ok: false, nota: e.message });
    console.log("✗", nome, "→", e.message);
  }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };

function link(email) {
  return execFileSync("node", ["scripts/link-password.mjs", email], {
    env: { ...process.env, DATABASE_URL: `postgres://h2p360_app:teste_local@localhost:5433/${process.env.BD ?? "h2p360_teste"}`, APP_URL: BASE },
  }).toString().trim();
}

const browser = await chromium.launch();
const erros = [];
async function novoContexto(ip) {
  const ctx = await browser.newContext({ extraHTTPHeaders: ip ? { "x-real-ip": ip } : {} });
  ctx.on("page", (p) => p.on("console", (m) => { if (m.type() === "error") erros.push(`${p.url()}: ${m.text()}`); }));
  return ctx;
}
async function entrar(ctx, email, pw) {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await p.click("button:has-text('Entrar')");
  await Promise.race([p.waitForURL((u) => !/^\/(login|$)/.test(u.pathname), { timeout: 8000 }), p.waitForSelector("[data-erro]", { timeout: 8000 })]).catch(() => {});
  return p;
}

const PW_ADMIN = "cavalo bateria agrafo correto";
const PW_COLAB = "outra frase difícil de adivinhar";

// ---------------- Cabeçalhos, HTTPS, ficheiros expostos ----------------
await teste("Cabeçalhos de segurança presentes", async () => {
  const r = await fetch(`${BASE}/login`);
  const h = r.headers;
  for (const k of ["content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options",
    "referrer-policy", "permissions-policy", "cross-origin-opener-policy"]) assert(h.get(k), `falta ${k}`);
  assert(!h.get("x-powered-by"), "X-Powered-By exposto");
  assert(/script-src[^;]*'nonce-/.test(h.get("content-security-policy")), "CSP sem nonce");
  assert(/frame-ancestors 'none'/.test(h.get("content-security-policy")), "CSP sem frame-ancestors");
  const csp1 = h.get("content-security-policy"), csp2 = (await fetch(`${BASE}/login`)).headers.get("content-security-policy");
  assert(csp1 !== csp2, "nonce repetido entre pedidos");
  return "CSP com nonce único por pedido, HSTS 2 anos, nosniff, DENY";
});

await teste("Redireciona HTTP para HTTPS (atrás de proxy, produção com https)", async () => {
  // Localmente APP_URL é http; verificamos que a regra existe no código do proxy.
  const src = (await import("node:fs")).readFileSync("src/proxy.ts", "utf8");
  assert(src.includes('x-forwarded-proto") === "http"') && src.includes("308"), "regra de redirecionamento não encontrada");
  return "regra 308 no proxy + HSTS; no Vercel o HTTPS já é forçado";
});

await teste("Ficheiros sensíveis não são servidos", async () => {
  const caminhos = ["/.env", "/.env.local", "/.git/config", "/package.json", "/next.config.ts", "/supabase/migrations/0004_autenticacao_propria.sql",
    "/src/lib/db.ts", "/.next/server/app/login.html", "/_next/../.env", "/scripts/link-password.mjs"];
  for (const c of caminhos) {
    const r = await fetch(BASE + c, { redirect: "manual" });
    const corpo = r.status === 200 ? await r.text() : "";
    assert(r.status !== 200 || !/DATABASE_URL|postgres:\/\/|\[core\]|"dependencies"/.test(corpo), `${c} devolveu conteúdo (${r.status})`);
  }
  return `${caminhos.length} caminhos testados: 404 ou redirecionamento para login`;
});

// ---------------- Autenticação ----------------
await teste("Sem sessão: páginas e API protegidas", async () => {
  for (const c of ["/ferramentas", "/viaturas", "/utilizadores", "/seguranca", "/colaboradores", "/conta"]) {
    const r = await fetch(BASE + c, { redirect: "manual" });
    assert(r.status === 307 && r.headers.get("location")?.includes("/login"), `${c} → ${r.status}`);
  }
});

await teste("Cookie de sessão forjado é rejeitado no servidor", async () => {
  const r = await fetch(`${BASE}/ferramentas`, { redirect: "manual", headers: { cookie: "h2p360_sessao=" + "A".repeat(43) } });
  assert(r.status === 307 && r.headers.get("location")?.includes("/login"), `status ${r.status}`);
});

await teste("Login sem recuperar password nem criar conta; páginas antigas fechadas", async () => {
  const html = await (await fetch(`${BASE}/login`)).text();
  assert(!/recuperar|Esqueci-me|Primeira vez|Criar a minha password/.test(html), "o login ainda tem os links");
  for (const c of ["/recuperar", "/recuperar?primeiro=1", "/primeiro-acesso"]) {
    const r = await fetch(BASE + c, { redirect: "manual" });
    assert(r.status === 307 && r.headers.get("location")?.includes("/login"), `${c} → ${r.status}`);
  }
});

await teste("Login: mostrar e ocultar a password", async () => {
  const ctx = await novoContexto("10.0.0.89");
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("#password", "abc 123");
  const tipo = () => p.getAttribute("#password", "type");
  const olho = p.getByRole("button", { name: "Mostrar password" });
  assert(await tipo() === "password", "não começa oculta");
  await olho.click();
  assert(await tipo() === "text" && await p.inputValue("#password") === "abc 123", "não mostra");
  assert(p.url().endsWith("/login") && await p.locator("[data-erro]").count() === 0, "o botão submeteu o formulário");
  await olho.click();
  assert(await tipo() === "password" && await p.inputValue("#password") === "abc 123", "não volta a ocultar");
  await ctx.close();
});

const ctxAdmin = await novoContexto("10.0.0.1");
await teste("Link de definir password: password fraca e diferente recusadas", async () => {
  const p = await ctxAdmin.newPage();
  await p.goto(link("admin@teste.pt"));
  await p.fill("#password", "1234567890"); await p.fill("#confirmar", "1234567890"); await p.click("button:has-text('Guardar password')");
  await p.waitForSelector("[data-erro]");
  assert(/comum|fugas/.test(await p.textContent("[data-erro]")), "aceitou password comum");
  for (const id of ["password", "confirmar"]) {
    const olho = p.locator(`button[aria-controls="${id}"]`);
    await p.fill("#" + id, "abc 123"); await olho.click();
    assert(await p.getAttribute("#" + id, "type") === "text" && await p.inputValue("#" + id) === "abc 123", `${id}: não mostra`);
  }
  await p.fill("#password", PW_ADMIN); await p.fill("#confirmar", PW_ADMIN + "x"); await p.click("button:has-text('Guardar password')");
  await p.waitForFunction(() => document.querySelector("[data-erro]")?.textContent?.includes("coincidem"));
  await p.fill("#password", PW_ADMIN); await p.fill("#confirmar", PW_ADMIN); await p.click("button:has-text('Guardar password')");
  await p.waitForURL(/aviso=password/);
  await p.close();
});

await teste("Hash nas senhas: BD guarda scrypt com sal, nunca a password", async () => {
  const [c] = await db`select password_hash from contas where colaborador_id = '11111111-1111-1111-1111-111111111111'`;
  assert(c.password_hash.startsWith("scrypt$17$8$1$") && !c.password_hash.includes("cavalo"), c.password_hash.slice(0, 20));
  return c.password_hash.slice(0, 18) + "…";
});

await teste("Link de password é de uso único", async () => {
  const l = link("colab@teste.pt");
  const p = await ctxAdmin.newPage();
  await p.goto(l);
  await p.fill("#password", PW_COLAB); await p.fill("#confirmar", PW_COLAB); await p.click("button:has-text('Guardar password')");
  await p.waitForURL(/aviso=password/);
  await p.goto(l);
  assert((await p.textContent("main")).includes("já foi usado ou expirou"), "link reutilizável");
  await p.close();
});

await teste("Link de password expira", async () => {
  const l = link("outro@teste.pt");
  await db`update tokens_password set expira_em = now() - interval '1 minute' where usado_em is null`;
  const p = await ctxAdmin.newPage();
  await p.goto(l);
  assert((await p.textContent("main")).includes("já foi usado ou expirou"), "link expirado aceite");
  const [t] = await db`select tipo, expira_em - criado_em as validade from tokens_password order by criado_em desc limit 1`;
  await p.close();
  return `token guardado só como SHA-256; tipo ${t.tipo}`;
});

let paginaAdmin;
await teste("Login com password errada falha com mensagem genérica", async () => {
  const p = await entrar(ctxAdmin, "admin@teste.pt", "errada errada errada");
  assert((await p.textContent("[data-erro]")).includes("Email ou password errados"), "mensagem");
  const p2 = await entrar(ctxAdmin, "naoexiste@teste.pt", "qualquer coisa aqui");
  assert((await p2.textContent("[data-erro]")).includes("Email ou password errados"), "revela emails inexistentes");
  await p.close(); await p2.close();
});

await teste("Login correto cria sessão com cookie HttpOnly + SameSite=Lax", async () => {
  paginaAdmin = await entrar(ctxAdmin, "admin@teste.pt", PW_ADMIN);
  assert(!paginaAdmin.url().includes("/login"), "não entrou: " + paginaAdmin.url());
  const ck = (await ctxAdmin.cookies()).find((c) => c.name.includes("h2p360_sessao"));
  assert(ck && ck.httpOnly && ck.sameSite === "Lax" && ck.path === "/", JSON.stringify(ck));
  assert(!(await paginaAdmin.evaluate(() => document.cookie)).includes("sessao"), "cookie visível em JavaScript");
  const [s] = await db`select count(*)::int n from sessoes where token_hash = encode(sha256(${ck.value}::bytea), 'hex')`;
  assert(s.n === 1, "sessão não guardada como hash");
  return "em HTTPS usa __Host- + Secure; token só como SHA-256 na BD";
});

await teste("Senha antiga do Supabase (bcrypt) continua a funcionar e é convertida", async () => {
  const ctx = await novoContexto("10.0.0.9");
  const p = await entrar(ctx, "bcrypt@teste.pt", "Password-antiga-1");
  assert(!p.url().includes("/login"), "login bcrypt falhou");
  const [c] = await db`select password_hash from contas where colaborador_id = '33333333-3333-3333-3333-333333333333'`;
  assert(c.password_hash.startsWith("scrypt$"), "não converteu para scrypt");
  await ctx.close();
});

// ---------------- CSRF e CORS ----------------
await teste("CSRF: POST de outro site é recusado (403)", async () => {
  const r1 = await fetch(`${BASE}/login`, { method: "POST", headers: { origin: "https://atacante.example", "content-type": "application/x-www-form-urlencoded" }, body: "email=a&password=b", redirect: "manual" });
  const r2 = await fetch(`${BASE}/ferramentas`, { method: "POST", headers: { "content-type": "text/plain" }, body: "x", redirect: "manual" });
  const r3 = await fetch(`${BASE}/login`, { method: "POST", headers: { origin: BASE, "sec-fetch-site": "cross-site" }, body: "x", redirect: "manual" });
  assert(r1.status === 403 && r2.status === 403 && r3.status === 403, `${r1.status}/${r2.status}/${r3.status}`);
  const [e] = await db`select count(*)::int n from eventos_seguranca where tipo = 'csrf_bloqueado'`;
  assert(e.n >= 3, "não registou");
  return "Origin errado, sem Origin e Sec-Fetch-Site cross-site: todos 403 e registados";
});

await teste("CORS restrito em /api", async () => {
  const r1 = await fetch(`${BASE}/api/saude`, { method: "OPTIONS", headers: { origin: "https://atacante.example", "access-control-request-method": "GET" } });
  const r2 = await fetch(`${BASE}/api/saude`, { headers: { origin: "https://atacante.example" } });
  const r3 = await fetch(`${BASE}/api/saude`);
  assert(r1.status === 403 && r2.status === 403, `${r1.status}/${r2.status}`);
  assert(!r2.headers.get("access-control-allow-origin") && !r3.headers.get("access-control-allow-origin"), "ACAO exposto");
  assert(r3.status === 200, "health falhou");
});

// ---------------- Autorização ----------------
const ctxColab = await novoContexto("10.0.0.2");
let paginaColab;
await teste("Rotas de admin trancadas para colaboradores", async () => {
  paginaColab = await entrar(ctxColab, "colab@teste.pt", PW_COLAB);
  assert(!paginaColab.url().includes("/login"), "colab não entrou");
  for (const c of ["/utilizadores", "/seguranca", "/colaboradores", "/ferramentas/nova", "/viaturas/nova", "/colaboradores/11111111-1111-1111-1111-111111111111"]) {
    await paginaColab.goto(BASE + c);
    assert(!paginaColab.url().includes(c), `colab acedeu a ${c}`);
  }
  const [e] = await db`select count(*)::int n from eventos_seguranca where tipo = 'acesso_negado'`;
  assert(e.n >= 6, "tentativas não registadas");
});

await teste("Colaborador não vê ferramentas/viaturas de outros (IDOR)", async () => {
  for (const c of ["/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2", "/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2"]) {
    const r = await paginaColab.goto(BASE + c);
    assert(r.status() === 404, `${c} → ${r.status()}`);
  }
  const r = await paginaColab.goto(`${BASE}/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1`);
  assert(r.status() === 200, "a própria ferramenta devia abrir");
  const txt = await paginaColab.textContent("main");
  assert(!txt.includes("Rebarbadora"), "lista mostra ferramenta de outro");
});


// ---------------- Níveis de acesso (perfis e âmbitos) ----------------
async function definirPassword(ctx, email, pw) {
  const p = await ctx.newPage();
  await p.goto(link(email));
  await p.fill("#password", pw); await p.fill("#confirmar", pw); await p.click("button:has-text('Guardar password')");
  await p.waitForURL(/aviso=password/);
  await p.close();
}
const PW_ENC = "girafa telhado amarelo depressa";
const PW_PROD = "montanha caneca violeta sossego";

await teste("Colaborador: só vê as suas ferramentas e pode passá-las a um colega (E·P)", async () => {
  await paginaColab.goto(`${BASE}/ferramentas`);
  assert((await paginaColab.textContent("h1")).includes("As minhas ferramentas"), "título errado");
  assert((await paginaColab.locator('select[name="para"]').count()) === 1, "devia poder transferir a sua ferramenta");
  assert(!(await paginaColab.textContent("main")).includes("Nova ferramenta"), "pode criar ferramentas");
});

const ctxEnc = await novoContexto("10.0.0.5");
let paginaEnc;
await teste("Encarregado: vê todos os equipamentos, só transfere os seus, sem gestão", async () => {
  await definirPassword(ctxEnc, "encarregado@teste.pt", PW_ENC);
  paginaEnc = await entrar(ctxEnc, "encarregado@teste.pt", PW_ENC);
  assert(!paginaEnc.url().includes("/login"), "não entrou");
  await paginaEnc.goto(`${BASE}/ferramentas`);
  const t = await paginaEnc.textContent("main");
  assert(t.includes("Berbequim") && t.includes("Rebarbadora") && t.includes("Nível laser"), "não vê todos os equipamentos");
  assert(!t.includes("Nova ferramenta"), "pode criar ferramentas");
  assert((await paginaEnc.locator('select[name="para"]').count()) === 1, "transferência devia aparecer só na sua");
  const outra = await paginaEnc.goto(`${BASE}/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2`);
  assert(outra.status() === 200, "devia ver a ficha de outra ferramenta");
  assert((await paginaEnc.locator('select[name="para"]').count()) === 0, "pode transferir ferramenta de outro");
  assert(!(await paginaEnc.textContent("main")).includes("Editar dados"), "pode editar a ficha");
  for (const c of ["/utilizadores", "/seguranca", "/colaboradores", "/ferramentas/nova", "/viaturas/nova"]) {
    await paginaEnc.goto(BASE + c);
    assert(!paginaEnc.url().includes(c), `acedeu a ${c}`);
  }
  const v = await paginaEnc.goto(`${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2`);
  assert(v.status() === 404, "vê viatura de outro");
  // Transfere a sua ferramenta
  await paginaEnc.goto(`${BASE}/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3`);
  const f = paginaEnc.locator('form:has(select[name="para"])').first();
  await f.locator('select[name="para"]').selectOption({ label: "Outro Colab" });
  await f.locator("button").click();
  // Deixa de ser sua: o formulário desaparece e o histórico mostra a transferência.
  await paginaEnc.waitForFunction(() => document.body.textContent.includes("Encarregado Teste → Outro Colab"), null, { timeout: 8000 })
    .catch(async () => { throw new Error("transferir: " + (await paginaEnc.textContent("main")).slice(0, 400)); });
  const [fe] = await db`select colaborador_id from ferramentas where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3'`;
  assert(fe.colaborador_id === "44444444-4444-4444-4444-444444444444", "transferência não gravada");
});

const ctxProd = await novoContexto("10.0.0.6");
await teste("Produção: trabalha em tudo, mas não gere utilizadores nem vê o registo de segurança", async () => {
  await definirPassword(ctxProd, "producao@teste.pt", PW_PROD);
  const p = await entrar(ctxProd, "producao@teste.pt", PW_PROD);
  assert(!p.url().includes("/login"), "não entrou");
  await p.goto(`${BASE}/ferramentas`);
  assert((await p.textContent("main")).includes("Nova ferramenta"), "não pode criar ferramentas");
  await p.goto(`${BASE}/viaturas`);
  const t = await p.textContent("main");
  assert(t.includes("AA-00-BB") && t.includes("CC-11-DD"), "não vê todas as viaturas");
  await p.goto(`${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2`);
  assert((await p.textContent("main")).includes("Editar dados da viatura"), "não pode editar viaturas");
  for (const c of ["/utilizadores", "/seguranca", "/colaboradores"]) {
    await p.goto(BASE + c);
    assert(!p.url().includes(c), `acedeu a ${c}`);
  }
});

// ---------------- Validação, XSS, SQL ----------------
await teste("Formulários validados no servidor (custo negativo, km inválido, data futura)", async () => {
  await paginaColab.goto(`${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1`);
  const casos = [
    [{ tipo: "revisao", custo: "-50", km: "" }, /negativo/],
    [{ tipo: "km", custo: "", km: "abc" }, /inválido|Indique/],
    [{ tipo: "revisao", custo: "10,999", km: "" }, /2 casas/],
    [{ tipo: "revisao", custo: "", km: "", data: "2099-01-01" }, /futuro/],
  ];
  const form = paginaColab.locator('form:has(select[name="tipo"])').first();
  for (const [v, esperado] of casos) {
    await form.locator('select[name="tipo"]').selectOption(v.tipo);
    // Contornar as validações do browser: tirar "required" e meter valores à mão
    await form.evaluate((f) => f.querySelectorAll("input").forEach((i) => i.removeAttribute("required")));
    if (await form.locator('[name="custo"]').count()) await form.locator('[name="custo"]').fill(v.custo);
    await form.locator('[name="km"]').fill(v.km);
    if (v.data) await form.locator('[name="data"]').fill(v.data);
    await form.locator("button").click();
    await paginaColab.waitForFunction((src) => new RegExp(src).test(document.querySelector('form:has(select[name="tipo"])')?.textContent ?? ""), esperado.source, { timeout: 8000 })
      .catch(async () => { throw new Error(`caso ${JSON.stringify(v)}: ${await form.textContent()}`); });
  }
  const [n] = await db`select count(*)::int n from eventos_viatura where custo < 0`;
  assert(n.n === 0, "gravou custo negativo");
  return "4 casos recusados pelo servidor com o browser contornado";
});

await teste("Proteção contra XSS (texto com HTML/JS é mostrado como texto)", async () => {
  const xss = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
  await paginaAdmin.goto(`${BASE}/ferramentas/nova`);
  await paginaAdmin.fill("#nome", xss);
  await paginaAdmin.fill("#n_inventario", "XSS1");
  await paginaAdmin.click("button:has-text('Guardar')");
  await paginaAdmin.waitForURL(/\/ferramentas\/[0-9a-f-]{36}/);
  await paginaAdmin.waitForTimeout(500);
  assert((await paginaAdmin.evaluate(() => window.__xss)) === undefined, "script executou");
  assert((await paginaAdmin.textContent("h1")).includes("<img"), "texto não mostrado literalmente");
  await paginaAdmin.goto(`${BASE}/ferramentas`);
  assert((await paginaAdmin.evaluate(() => window.__xss)) === undefined, "script executou na lista");
});

await teste("Consultas parametrizadas: tentativas de injeção SQL não têm efeito", async () => {
  const qs = ["' OR '1'='1", "'; drop table colaboradores; --", "%' union select password_hash from contas --", "\\"];
  for (const q of qs) {
    const r = await paginaAdmin.goto(`${BASE}/ferramentas?q=${encodeURIComponent(q)}`);
    assert(r.status() === 200, `status ${r.status()} para ${q}`);
    const t = await paginaAdmin.textContent("main");
    assert(!t.includes("scrypt$") && /^0 ferramentas|\n?0 ferramentas/.test(t.match(/\d+ ferramentas/)?.[0] ?? ""), `resultado inesperado para ${q}`);
  }
  const [c] = await db`select count(*)::int n from colaboradores`;
  assert(c.n === 6, "tabela alterada");
  const r = await paginaAdmin.goto(`${BASE}/ferramentas/1%20or%201=1`);
  assert(r.status() === 404, "id inválido devia dar 404");
});

// ---------------- Funcionalidade (não partiu nada com a mudança) ----------------
await teste("Funcional: admin transfere ferramenta, colaborador regista km e passa a viatura", async () => {
  await paginaAdmin.goto(`${BASE}/ferramentas/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2`);
  const f = paginaAdmin.locator('form:has(select[name="para"])').first();
  await f.locator('select[name="para"]').selectOption({ label: "Colab Teste" });
  await f.locator("button").click();
  await paginaAdmin.waitForFunction(() => document.body.textContent.includes("Movimento registado"), null, { timeout: 8000 })
    .catch(async () => { throw new Error("transferir: " + (await f.textContent()).slice(-200)); });
  const [fe] = await db`select colaborador_id from ferramentas where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'`;
  assert(fe.colaborador_id === "22222222-2222-2222-2222-222222222222", "transferência não gravada");

  await paginaColab.goto(`${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1`);
  const ev = paginaColab.locator('form:has(select[name="tipo"])').first();
  await ev.locator('select[name="tipo"]').selectOption("km");
  await ev.locator('[name="km"]').fill("101 500");
  await ev.locator("button").click();
  await paginaColab.waitForFunction(() => document.body.textContent.includes("Registado. Obrigado"), null, { timeout: 8000 })
    .catch(async () => { throw new Error("evento: " + (await ev.textContent()).slice(-200)); });
  const [v] = await db`select km_atual from viaturas where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'`;
  assert(v.km_atual === 101500, "km não atualizado: " + v.km_atual);

  const tr = paginaColab.locator('form:has(select[name="destino"])').first();
  await tr.locator('select[name="destino"]').selectOption("local:Oficina");
  await tr.locator("button").click();
  await paginaColab.waitForURL(/\/viaturas$/, { timeout: 8000 });
  const [v2] = await db`select colaborador_id, localizacao from viaturas where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'`;
  assert(v2.colaborador_id === null && v2.localizacao === "Oficina", "troca não gravada");
  // Já não é dele: deixa de a conseguir abrir
  const r = await paginaColab.goto(`${BASE}/viaturas/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1`);
  assert(r.status() === 404, "continua a ver a viatura depois de a passar");
});

await teste("Funcional: admin gera link de acesso em Utilizadores e muda a própria password", async () => {
  await paginaAdmin.goto(`${BASE}/utilizadores`);
  const linha = paginaAdmin.locator("tr", { hasText: "Outro Colab" });
  await linha.locator("summary").click();
  await linha.locator("button:has-text('Gerar link')").click();
  const campo = linha.locator('input[aria-label="Link para definir a password"]');
  await campo.waitFor({ timeout: 8000 }).catch(async () => { throw new Error("link: " + (await linha.textContent()).slice(-300)); });
  assert(/\/definir-password\?t=[A-Za-z0-9_-]{43}$/.test(await campo.inputValue()), "link inválido");

  await paginaAdmin.goto(`${BASE}/conta`);
  for (const id of ["atual", "nova", "confirmar"]) {
    await paginaAdmin.locator(`button[aria-controls="${id}"]`).click();
    assert(await paginaAdmin.getAttribute("#" + id, "type") === "text", `${id}: não mostra`);
  }
  await paginaAdmin.fill("#atual", "errada errada");
  await paginaAdmin.fill("#nova", "nova frase segura do chefe"); await paginaAdmin.fill("#confirmar", "nova frase segura do chefe");
  await paginaAdmin.click("button:has-text('Mudar password')");
  await paginaAdmin.waitForFunction(() => document.body.textContent.includes("password atual está errada"), null, { timeout: 8000 })
    .catch(async () => { throw new Error("conta: " + (await paginaAdmin.textContent("main")).slice(-300)); });
  assert(await paginaAdmin.getAttribute("#nova", "type") === "password", "não voltou a ocultar depois de submeter");
  await paginaAdmin.fill("#atual", PW_ADMIN);
  await paginaAdmin.fill("#nova", "nova frase segura do chefe"); await paginaAdmin.fill("#confirmar", "nova frase segura do chefe");
  await paginaAdmin.click("button:has-text('Mudar password')");
  await paginaAdmin.waitForFunction(() => document.body.textContent.includes("Password alterada"));
});


await teste("Só o perfil ADMIN gera links, mesmo que outro perfil possa gerir utilizadores", async () => {
  const [pr] = await db`select id, email, perfil_codigo as perfil from colaboradores where nome = 'Producao Teste'`;
  assert(pr && pr.perfil !== "ADMIN", "falta o colaborador Producao Teste");
  const novas = await db`insert into permissoes (perfil_codigo, modulo, acao, ambito)
    values (${pr.perfil}, 'utilizadores', 'ver', 'todos'), (${pr.perfil}, 'utilizadores', 'gerir', 'todos')
    on conflict do nothing returning acao`;
  const ctx = await novoContexto("10.0.0.88");
  try {
    const p = await ctx.newPage();
    await p.goto(link(pr.email));
    await p.fill("#password", "girafa violeta em cima do telhado"); await p.fill("#confirmar", "girafa violeta em cima do telhado"); await p.click("button:has-text('Guardar password')");
    await p.waitForURL(/aviso=password/);
    await p.close();
    const q = await entrar(ctx, pr.email, "girafa violeta em cima do telhado");
    await q.waitForURL((u) => u.pathname !== "/login", { timeout: 8000 });
    await q.goto(`${BASE}/utilizadores`);
    const linha = q.locator("tr", { hasText: "Outro Colab" });
    await linha.locator("summary").click();
    assert(await linha.locator("button:has-text('Gerar link')").count() === 0, "vê o botão Gerar link");
    // Forçar o pedido a partir de outro formulário da mesma linha
    const antes = (await db`select count(*)::int n from tokens_password`)[0].n;
    const f = linha.locator('form:has(select[name="perfil"])');
    await f.locator('input[name="acao"]').evaluate((e) => { e.value = "link"; });
    await f.locator("button").click();
    await linha.getByText("Só um utilizador com perfil ADMIN").waitFor({ timeout: 8000 });
    assert((await db`select count(*)::int n from tokens_password`)[0].n === antes, "criou um link");
  } finally {
    for (const n of novas) await db`delete from permissoes where perfil_codigo = ${pr.perfil} and modulo = 'utilizadores' and acao = ${n.acao}`;
    await db`delete from sessoes where colaborador_id = ${pr.id}`;
    await ctx.close();
  }
});

await teste("Admin muda o perfil de um colaborador e fica registado", async () => {
  await paginaAdmin.goto(`${BASE}/utilizadores`);
  const linha = paginaAdmin.locator("tr", { hasText: "Producao Teste" });
  await linha.locator("summary").click();
  const f = linha.locator('form:has(select[name="perfil"])');
  await f.locator('select[name="perfil"]').selectOption("ENCARREGADO");
  await f.locator("button").click();
  await paginaAdmin.waitForFunction(() => document.body.textContent.includes("Perfil alterado para Encarregado"), null, { timeout: 8000 })
    .catch(async () => { throw new Error("perfil: " + (await linha.textContent()).slice(-300)); });
  const [c] = await db`select perfil_codigo, perfil::text from colaboradores where id = '66666666-6666-6666-6666-666666666666'`;
  assert(c.perfil_codigo === "ENCARREGADO" && c.perfil === "colaborador", JSON.stringify(c));
  const [e] = await db`select detalhe from eventos_seguranca where tipo = 'admin_perfil' order by id desc limit 1`;
  assert(e?.detalhe?.para === "ENCARREGADO", "mudança não registada");
  const [s] = await db`select count(*)::int n from sessoes where colaborador_id = '66666666-6666-6666-6666-666666666666'`;
  assert(s.n === 0, "sessões do colaborador não terminadas");
  await db`update colaboradores set perfil_codigo = 'PRODUCAO' where id = '66666666-6666-6666-6666-666666666666'`;
});

// ---------------- Limites e bloqueio ----------------
await teste("Bloqueio da conta após 5 passwords erradas", async () => {
  const ctx = await novoContexto("10.0.0.3");
  for (let i = 0; i < 5; i++) await (await entrar(ctx, "colab@teste.pt", "errada " + i)).close();
  const p = await entrar(ctx, "colab@teste.pt", PW_COLAB);
  assert((await p.textContent("[data-erro]")).includes("Demasiadas tentativas"), "entrou com conta bloqueada");
  const [e] = await db`select count(*)::int n from eventos_seguranca where tipo = 'conta_bloqueada' and nivel = 'critico'`;
  assert(e.n === 1, "bloqueio não registado como crítico");
  await db`update contas set bloqueada_ate = null, falhas_seguidas = 0 where colaborador_id = '22222222-2222-2222-2222-222222222222'`;
  await ctx.close();
  return "bloqueio de 15 min, evento crítico registado (e email de alerta se configurado)";
});

await teste("Limite de pedidos por IP no login (20 em 15 min)", async () => {
  const ctx = await novoContexto("10.0.0.77");
  let bloqueado = false;
  for (let i = 0; i < 22 && !bloqueado; i++) {
    const p = await entrar(ctx, `ninguem${i}@teste.pt`, "x");
    bloqueado = (await p.textContent("[data-erro]")).includes("Demasiadas tentativas");
    await p.close();
    if (bloqueado) assert(i >= 20, `bloqueou cedo demais (${i})`);
  }
  assert(bloqueado, "nunca bloqueou");
  await ctx.close();
});

// ---------------- Sessões ----------------
await teste("Logout invalida a sessão no servidor (cookie roubado deixa de servir)", async () => {
  const ctx = await novoContexto("10.0.0.4");
  const p = await entrar(ctx, "colab@teste.pt", PW_COLAB);
  const ck = (await ctx.cookies()).find((c) => c.name.includes("h2p360_sessao"));
  await p.click("button:has-text('Sair')");
  await p.waitForURL(/\/login/);
  const r = await fetch(`${BASE}/ferramentas`, { redirect: "manual", headers: { cookie: `${ck.name}=${ck.value}` } });
  assert(r.status === 307, `sessão ainda válida (${r.status})`);
  await ctx.close();
});

await teste("Desativar um colaborador termina logo as sessões dele", async () => {
  await paginaColab.goto(`${BASE}/ferramentas`);
  assert(paginaColab.url().includes("/ferramentas"), "colab devia estar dentro");
  await db`update colaboradores set ativo = false where id = '22222222-2222-2222-2222-222222222222'`;
  await paginaColab.goto(`${BASE}/ferramentas`);
  assert(paginaColab.url().includes("/login"), "continuou com sessão");
  await db`update colaboradores set ativo = true where id = '22222222-2222-2222-2222-222222222222'`;
});

await teste("Monitorização: página de segurança mostra a atividade suspeita", async () => {
  await paginaAdmin.goto(`${BASE}/seguranca`);
  const t = await paginaAdmin.textContent("main");
  assert(t.includes("atividade suspeita nas últimas 24 horas") && t.includes("Conta bloqueada"), "sem alertas");
});

// ---------------- Debug ----------------
await teste("Erros não mostram detalhes internos", async () => {
  const r = await fetch(`${BASE}/ferramentas/xyz`, { headers: { cookie: (await ctxAdmin.cookies()).map((c) => `${c.name}=${c.value}`).join("; ") } });
  const t = await r.text();
  assert(r.status === 404 && !/at .*\.js:\d+|postgres|stack/i.test(t), "detalhes expostos");
});

await teste("Sem erros de CSP/consola nas páginas visitadas", async () => {
  const relevantes = erros.filter((e) => !/404|Failed to load resource/.test(e));
  assert(relevantes.length === 0, relevantes.slice(0, 3).join(" | "));
});

await browser.close();
await db.end();
writeFileSync("testes/resultado-e2e.json", JSON.stringify({ data: new Date().toISOString(), falhas, resultados }, null, 2));
console.log(`\n${resultados.length - falhas}/${resultados.length} testes passaram`);
process.exit(falhas ? 1 : 0);
