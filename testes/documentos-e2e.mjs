#!/usr/bin/env node
// Testes de juntar documentos de obras, empresas e trabalhadores, contra testes/mock-graph.mjs e testes/mock-claude.mjs.
// Uso: testes/correr.sh documentos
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
  try { const n = await fn(); console.log("✓", nome, n ? `(${n})` : ""); } catch (e) { falhas++; console.log("✗", nome, "→", e.message.split("\n")[0], (e.stack.match(/documentos-e2e.mjs:\d+/g) || []).join(",")); }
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

const MOCK = "http://localhost:4011";
const estado = async () => (await fetch(`${MOCK}/estado`)).json();
const modo = (m) => fetch(`${MOCK}/modo`, { method: "POST", body: JSON.stringify({ modo: m }) });


const COLAB = "22222222-2222-2222-2222-222222222222";
const [emp] = await db`insert into empresas (nome, nif, e_subempreiteiro) values ('Volt Norte, Lda', '501442600', true) returning id`;
await db`insert into empresas (nome, e_subempreiteiro) values ('Faísca Nova Unipessoal', true)`;
const [lucas] = await db`insert into colaboradores (nome, nif, empresa_id, perfil, perfil_codigo) values ('Lucas de Castro Metzner', '123456789', ${emp.id}, 'colaborador', 'COLABORADOR') returning id`;
await db`insert into obras (codigo, nome, estado) values ('IE117', 'Spark', 'em_curso')`;
/** "PDF" que o simulador da API lê: o JSON é a leitura devolvida. */
const pdf = (name, leitura) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n${leitura ? JSON.stringify(leitura) : "sem leitura"}\n`) });
const largar = (p, fs) => p.setInputFiles("input[aria-label='Ficheiros a juntar']", fs);
const linha = (p, nome) => p.locator(`fieldset[data-ficheiro="${nome}"]`);
const lidos = (p) => p.waitForSelector("button:text-matches('^Guardar \\\\d+ documento')");
const prod = await sessao("producao@teste.pt");

await teste("Vários ficheiros de uma vez: lê, reconhece obra, empresa e trabalhador e guarda nas pastas existentes", async () => {
  await prod.goto(`${BASE}/documentos`);
  await largar(prod, [
    pdf("scan1.pdf", { de_quem: "trabalhador", tipo_codigo: "ficha_aptidao", trabalhador_nome: "LUCAS METZNER", trabalhador_nif: "123 456 789", data_emissao: "2026-10-01", data_validade: "2027-10-01" }),
    pdf("scan2.pdf", { de_quem: "empresa", tipo_codigo: "seguro_at", empresa_nome: "VOLT NORTE LDA", empresa_nif: "501442600", descricao: "Apólice 123", data_validade: "2027-06-30" }),
    pdf("scan3.pdf", { de_quem: "obra", tipo_codigo: "pss", obra: "IE 117 Spark" }),
    pdf("scan4.pdf", { de_quem: "trabalhador", tipo_codigo: "ficha_epi", trabalhador_nome: "Colab Teste" }),
  ]);
  await lidos(prod); await foto(prod, "varios");
  const valores = await prod.locator("fieldset[data-ficheiro] input[list]").evaluateAll((e) => e.map((x) => x.value));
  assert(JSON.stringify(valores) === JSON.stringify(["Trabalhador · Lucas de Castro Metzner (Volt Norte, Lda)", "Empresa · Volt Norte, Lda", "Obra · IE117 · Spark", "Trabalhador · Colab Teste"]), JSON.stringify(valores));
  await prod.click("button:text-is('Guardar 4 documentos')"); await ok(prod, "4 documentos guardados.");
  const { ficheiros } = await estado();
  assert(JSON.stringify(ficheiros.map((f) => f.caminho)) === JSON.stringify([
    "3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte/Trabalhadores/Lucas_Metzner/scan1.pdf", "3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte/Empresa/scan2.pdf",
    "2_PRODUCAO/2.1_IE/IE117 - SPARK/07.QAS/71_DOCUMENTAÇÃO/scan3.pdf", "3_QAS/3.2_RH/322_TRABALHADORES/H2P/026_Colab_Teste/scan4.pdf"]), JSON.stringify(ficheiros));
  const [d] = await db`select data_validade::text v, link, nome_ficheiro n from documentos_trabalhador where colaborador_id = ${lucas.id}`;
  assert(d.v === "2027-10-01" && d.link.endsWith("/Lucas_Metzner/scan1.pdf") && d.n === "scan1.pdf", JSON.stringify(d));
});

await teste("Conta do Claude sem saldo: preenche pelo nome do ficheiro e deixa guardar", async () => {
  await prod.goto(`${BASE}/documentos`);
  await largar(prod, [pdf("EPI_Lucas_Metzner_assinado.pdf"), pdf("PSS_IE117.pdf")]);
  await lidos(prod); await ok(prod, "sem saldo"); await foto(prod, "sem-saldo");
  const l = linha(prod, "EPI_Lucas_Metzner_assinado.pdf");
  assert(await l.locator("select").inputValue() === "ficha_epi" && /Lucas/.test(await l.locator("input[list]").inputValue()), "sugestão pelo nome");
  assert(await linha(prod, "PSS_IE117.pdf").locator("select").inputValue() === "pss", "tipo da obra");
  await prod.click("button:text-is('Guardar 2 documentos')"); await ok(prod, "2 documentos guardados.");
});

await teste("Sem a opção de leitura, nada vai para a API; «São todos de» aplica-se a todos", async () => {
  const antes = await (await fetch("http://localhost:4010/ultimo")).text();
  await prod.goto(`${BASE}/documentos`); await prod.uncheck("text=Ler os dados automaticamente");
  await largar(prod, [pdf("a.pdf", {}), pdf("b.pdf", {})]);
  await prod.fill("input[id$='-todos']", "Empresa · Faísca Nova Unipessoal");
  for (const n of ["a.pdf", "b.pdf"]) await linha(prod, n).locator("select").selectOption("seguro_rc");
  await prod.click("button:text-is('Guardar 2 documentos')"); await ok(prod, "0 documentos guardados, 2 por resolver."); await ok(prod, "indique a data");
  for (const n of ["a.pdf", "b.pdf"]) await linha(prod, n).locator("input[type=date]").first().fill("2027-01-31");
  await prod.click("button:text-is('Guardar 2 documentos')"); await ok(prod, "2 documentos guardados.");
  assert(await (await fetch("http://localhost:4010/ultimo")).text() === antes, "enviou para a API");
  assert((await estado()).pastas.includes("3_QAS/3.4_SUBEMPREITEIROS/Faísca Nova Unipessoal/Empresa"), "pasta nova");
});

await teste("Nome repetido não substitui; recusa do SharePoint não regista nada e permite só os dados", async () => {
  await prod.goto(`${BASE}/colaboradores/${lucas.id}`);
  await largar(prod, [pdf("scan1.pdf", { tipo_codigo: "ficha_epi", de_quem: "trabalhador", trabalhador_nome: "Outra Pessoa" })]); await lidos(prod);
  await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "1 documento guardado.");
  assert((await estado()).ficheiros.at(-1).caminho.endsWith("scan1 1.pdf"), "substituiu");
  const n = async () => (await db`select count(*)::int n from documentos_trabalhador where colaborador_id = ${lucas.id}`)[0].n;
  const antes = await n(); await modo("recusa");
  await largar(prod, [pdf("epi2.pdf", { tipo_codigo: "ficha_epi" })]); await lidos(prod);
  await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "não tem autorização para escrever");
  assert(await n() === antes, "registou sem ficheiro");
  await prod.click("text=Registar só os dados, sem o ficheiro"); await ok(prod, "epi2.pdf guardado"); assert(await n() === antes + 1, "não registou");
});

await teste("Aviso quando o documento é de outra pessoa; formatos errados são recusados", async () => {
  await prod.goto(`${BASE}/colaboradores/${lucas.id}`);
  await largar(prod, [pdf("x.pdf", { de_quem: "trabalhador", tipo_codigo: "ficha_epi", trabalhador_nome: "Colab Teste" }), { name: "virus.exe", mimeType: "application/x", buffer: Buffer.from("MZ") }, { name: "falso.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ") }]);
  await lidos(prod); await ok(prod, "parece ser de Colab Teste"); await ok(prod, "virus.exe: formato não suportado");
  await linha(prod, "falso.pdf").locator("select").selectOption("ficha_epi"); await linha(prod, "x.pdf").locator("text=Retirar").click();
  const antes = (await estado()).ficheiros.length;
  await prod.click("button:text-is('Guardar 1 documento')"); await prod.waitForSelector("fieldset p[role=alert]");
  assert((await estado()).ficheiros.length === antes, "guardou um ficheiro falso");
});

await teste("Arrastar e largar, atalhos das empresas, pesquisa e telemóvel", async () => {
  await prod.goto(`${BASE}/empresas?q=Lucas`); await prod.click("tr:has-text('Lucas') a:text-is('Juntar documentos')");
  await prod.waitForSelector("h2:has-text('Juntar documentos de Lucas')");
  const dt = await prod.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["%PDF-1.4\nx"], "largado.pdf", { type: "application/pdf" })); return d; });
  await prod.dispatchEvent("div.border-dashed", "drop", { dataTransfer: dt }); await linha(prod, "largado.pdf").waitFor();
  await prod.goto(`${BASE}/documentos?estado=todos&q=metzner`);
  const nomes = await prod.locator("table tbody td:first-child").allTextContents(); assert(nomes.length >= 2 && nomes.every((x) => x.includes("Metzner")), JSON.stringify(nomes));
  await prod.setViewportSize({ width: 390, height: 844 }); await prod.goto(`${BASE}/documentos`); await largar(prod, [pdf("EPI_Lucas_Metzner.pdf")]); await lidos(prod); await foto(prod, "telemovel");
  const larg = await prod.evaluate(() => document.documentElement.scrollWidth); assert(larg <= 390, `transborda: ${larg}`);
});

await teste("Documento do trabalhador preenche a ficha; o que já lá está só muda se for escolhido", async () => {
  await db`update colaboradores set morada = 'Rua Antiga 1' where id = ${lucas.id}`;
  await prod.setViewportSize({ width: 1280, height: 900 }); await prod.goto(`${BASE}/colaboradores/${lucas.id}`);
  const cc = (validade) => ({ de_quem: "trabalhador", tipo_codigo: "cartao_cidadao", trabalhador_nome: "Lucas Metzner", trabalhador_nif: "123456789", data_validade: validade });
  await largar(prod, [pdf("cc.pdf", { ...cc("2030-05-01"), ficha: [{ campo: "niss", valor: "123 4567 8901" }, { campo: "cc_numero", valor: "12345678 9 ZZ0" }, { campo: "cc_validade", valor: "2030-05-01" },
    { campo: "data_nascimento", valor: "1990-02-03" }, { campo: "morada", valor: "Rua Nova 2" }, { campo: "nif", valor: "123456789" }, { campo: "codigo_postal", valor: "errado" }, { campo: "iban", valor: "PT50000201231234567890154" }] })]);
  await lidos(prod); await ok(prod, "Passar para a ficha do trabalhador"); await ok(prod, "na ficha está Rua Antiga 1"); await foto(prod, "ficha");
  assert(await prod.locator("fieldset fieldset input[type=checkbox]").count() === 5, "campos a mais ou a menos");
  await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "Ficha atualizada (4 campos).");
  const [c] = await db`select niss, cc_numero, to_char(data_nascimento, 'YYYY-MM-DD') n, morada, iban from colaboradores where id = ${lucas.id}`;
  assert(c.niss === "12345678901" && c.cc_numero === "12345678 9 ZZ0" && c.n === "1990-02-03" && c.morada === "Rua Antiga 1" && c.iban === null, JSON.stringify(c));
  await prod.waitForFunction(() => document.querySelector("#fc-niss")?.value === "12345678901" && document.querySelector("#fc-data_nascimento")?.value === "1990-02-03");
  // A identificação da ficha não se repete quando já há o documento.
  const a = await db`select origem, ativo from documentos_todos where entidade_id = ${lucas.id} and tipo_codigo = 'cartao_cidadao' order by origem`;
  assert(a.length === 2 && a[0].ativo && !a[1].ativo, JSON.stringify(a));
});

await teste("Documento novo do mesmo tipo: o antigo passa a Inativo, dois do mesmo lote ficam, e a caixa muda à mão", async () => {
  await prod.goto(`${BASE}/colaboradores/${lucas.id}`);
  const lista = () => db`select id, nome_ficheiro n, ativo from documentos_trabalhador where colaborador_id = ${lucas.id} and tipo_codigo = 'ficha_aptidao' order by criado_em`;
  await db`delete from documentos_trabalhador where colaborador_id = ${lucas.id} and tipo_codigo = 'ficha_aptidao'`;
  const fam = (n, v) => pdf(n, { tipo_codigo: "ficha_aptidao", data_validade: v });
  await largar(prod, [fam("f1.pdf", "2026-01-31"), fam("f2.pdf", "2026-01-31")]); await lidos(prod); await prod.click("button:text-is('Guardar 2 documentos')"); await ok(prod, "2 documentos guardados.");
  assert((await lista()).every((x) => x.ativo), "os dois do mesmo lote anularam-se");
  await largar(prod, [fam("f3.pdf", "2028-01-31")]); await lidos(prod); await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "Os 2 anteriores passaram a inativos.");
  assert(JSON.stringify((await lista()).map((x) => x.ativo)) === "[false,false,true]", JSON.stringify(await lista()));
  // Um mais antigo não anula o atual, e com a caixa desligada nada muda.
  await largar(prod, [fam("f0.pdf", "2025-01-31")]); await lidos(prod); await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "f0.pdf guardado");
  assert((await lista())[2].ativo, "o mais antigo anulou o atual");
  await largar(prod, [fam("f4.pdf", "2029-01-31")]); await lidos(prod); await prod.uncheck("text=o antigo passa a Inativo >> nth=0"); await prod.click("button:text-is('Guardar 1 documento')"); await ok(prod, "f4.pdf guardado");
  assert((await lista())[2].ativo, "mudou com a caixa desligada");
  await prod.goto(`${BASE}/documentos?estado=inativos&q=metzner`); await foto(prod, "inativos");
  const l = prod.locator("tr:has-text('f1.pdf')"); await l.locator("text=Inativo").waitFor(); await l.locator("input[type=checkbox]").click(); await l.waitFor({ state: "detached" });
  assert((await lista())[0].ativo, "a caixa não gravou");
  await prod.goto(`${BASE}/documentos?estado=expirado&q=metzner`); const t = await prod.locator("table").textContent(); assert(t.includes("f1.pdf") && !t.includes("f2.pdf"), "inativo nos alertas");
});

await teste("Depois de escolher Obra ou Trabalhador, volta-se a Todos", async () => {
  await prod.goto(`${BASE}/documentos?estado=todos`);
  const tr = () => prod.locator("table tbody tr").count(); const n = await tr();
  await prod.click("a:text-is('Obra')"); await prod.waitForURL(/de=obra/); await prod.waitForFunction((x) => document.querySelectorAll("table tbody tr").length < x, n);
  await prod.locator("a:text-is('Todos')").last().click(); await prod.waitForURL((u) => !u.search.includes("de=")); await prod.waitForFunction((x) => document.querySelectorAll("table tbody tr").length === x, n);
});

await teste("Colaborador só junta os seus documentos e não recebe pistas de outros", async () => {
  const c = await sessao("colab@teste.pt"); await c.goto(`${BASE}/documentos`);
  await largar(c, [pdf("meu.pdf", { de_quem: "trabalhador", tipo_codigo: "ficha_epi", trabalhador_nome: "Lucas Metzner" })]); await lidos(c);
  const r = await c.evaluate(async (l) => { const fd = new FormData(); fd.set("ficheiro", new File([`%PDF-1.4\n${l}\n`], "m.pdf")); return (await fetch("/documentos/ler", { method: "POST", body: fd })).json(); }, JSON.stringify({ de_quem: "trabalhador", trabalhador_nome: "Lucas Metzner" }));
  assert(r.entidade_id === null, JSON.stringify(r));
  await c.click("button:text-is('Guardar 1 documento')"); await ok(c, "1 documento guardado.");
  const [d] = await db`select count(*)::int n from documentos_trabalhador where colaborador_id = ${COLAB} and nome_ficheiro = 'meu.pdf'`; assert(d.n === 1, "não ficou no próprio");
});

await browser.close();
await db.end();
console.log(falhas ? `${falhas} falha(s)` : "Tudo OK");
process.exit(falhas ? 1 : 0);
