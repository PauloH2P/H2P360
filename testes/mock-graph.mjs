#!/usr/bin/env node
// Simula o login da Microsoft e a parte da Graph usada para criar pastas (porta 4011). Uso: M365_URL_TESTE=http://localhost:4011
// POST /editar {"caminho"} finge que uma pessoa alterou esse ficheiro (ou o pôs lá, se não existir).
// GET /estado mostra as pastas, as cópias e os ficheiros (conteúdo em base64); POST /modo {"modo":"falha"|"lento"|""} muda o resultado da próxima cópia.
import http from "node:http";
import { gerarModelo } from "./livro-orcamento.mjs";
const SITE = "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados";
const pastas = new Set(["2_PRODUCAO", "2_PRODUCAO/2.1_IE", "2_PRODUCAO/2.1_IE/IE000 - NOME OBRA", "2_PRODUCAO/2.1_IE/IE117 - SPARK", "2_PRODUCAO/2.2_AVAC", "3_PRIVADO",
  "1_COMERCIAL/1.1 - ORÇAMENTOS", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P950 - M - ORÇ - Hotel", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P951 - D - ORÇ - A", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P951- R - ORÇ - B",
  "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P_1-250", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P99999 - ORÇ - XXXXXX", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P99999 - ORÇ - XXXXXX/01_ConsultasClientes", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P99999 - ORÇ - XXXXXX/02_Processo", "1_COMERCIAL/1.1 - ORÇAMENTOS/H2P_1-250/H2P120 - H - ORÇ - Antigo",
  "3_QAS/3.5_OBRAS", "3_QAS/3.5_OBRAS/1_Fechadas", "3_QAS/3.5_OBRAS/1_Fechadas/IE40_Loja", "3_QAS/3.7_VIATURAS", "3_QAS/3.7_VIATURAS/01 - KANGOO_AA-00-BB", "3_QAS/3.8_EQUIPAMENTOS",
  "2_PRODUCAO/2.1_IE/IE040 - LOJA",
  "2_PRODUCAO/2.1_IE/IE117 - SPARK/04_COMPRAS", "2_PRODUCAO/2.1_IE/IE117 - SPARK/04_COMPRAS/41_MAPAS COMPARATIVOS", "2_PRODUCAO/2.1_IE/IE117 - SPARK/04_COMPRAS/41_MAPAS COMPARATIVOS/ca",
  "2_PRODUCAO/2.1_IE/IE117 - SPARK/07.QAS", "2_PRODUCAO/2.1_IE/IE117 - SPARK/07.QAS/71_DOCUMENTAÇÃO",
  "3_QAS", "3_QAS/3.4_SUBEMPREITEIROS", "3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte", "3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte/Trabalhadores", "3_QAS/3.4_SUBEMPREITEIROS/Volt_Norte/Trabalhadores/Lucas_Metzner",
  "3_QAS/3.2_RH", "3_QAS/3.2_RH/322_TRABALHADORES", "3_QAS/3.2_RH/322_TRABALHADORES/H2P", "3_QAS/3.2_RH/322_TRABALHADORES/H2P/026_Colab_Teste"]);
const ficheiros = [];
// Ficheiros do modelo de orçamento e das suas cópias.
const modelo = new Set(["1_COMERCIAL/1.1 - ORÇAMENTOS/H2P99999 - ORÇ - XXXXXX/02_Processo/H2P-XXX-ORÇ - XXXXX.xlsx"]);
// Conteúdo dos Excel do modelo e das cópias, depois de alterados. Quem ainda não foi alterado é o modelo vazio.
const vazio = Buffer.from(gerarModelo()), alterados = new Map();
const doModelo = (c) => alterados.get(c) ?? { dados: vazio, versao: 1 };
const comConteudo = (c) => modelo.has(c) ? { id: id(c), name: c.split("/").pop(), file: {}, size: doModelo(c).dados.length, eTag: `v${doModelo(c).versao}`, webUrl: `${SITE}/${c.split("/").map(encodeURIComponent).join("/")}`, "@microsoft.graph.downloadUrl": `http://localhost:4011/descarregar/${id(c)}` } : null;
const envios = [];
const copias = [];
let modo = "";
const id = (c) => Buffer.from(c).toString("base64url");
const item = (c) => ({ id: id(c), name: c.split("/").pop(), folder: {}, webUrl: `${SITE}/${c.split("/").map(encodeURIComponent).join("/")}` });
const itemFicheiro = (f) => ({ id: id(f.caminho), name: f.caminho.split("/").pop(), file: {}, webUrl: `${SITE}/${f.caminho.split("/").map(encodeURIComponent).join("/")}`,
  size: f.bytes, eTag: "v1", "@microsoft.graph.downloadUrl": `http://localhost:4011/descarregar/${id(f.caminho)}`,
  lastModifiedBy: { user: f.pessoa ? { email: "pessoa@h2p.pt", displayName: "Pessoa" } : { displayName: "SharePoint App" } } });
http.createServer((req, res) => {
  const partesB = []; req.on("data", (c) => partesB.push(c)); req.on("end", () => {
    const bruto = Buffer.concat(partesB), b = bruto.toString();
    const u = new URL(req.url, "http://localhost:4011"), p = decodeURIComponent(u.pathname);
    const r = (s, d, h = {}) => { res.writeHead(s, { "content-type": "application/json", ...h }); res.end(JSON.stringify(d)); };
    if (p === "/estado") return r(200, { pastas: [...pastas], copias, ficheiros, modelo: [...modelo], alterados: Object.fromEntries([...alterados].map(([c, a]) => [c, a.dados.toString("base64")])) });
    if (p === "/editar") {
      const { caminho } = JSON.parse(b), f = ficheiros.find((x) => x.caminho === caminho);
      if (f) f.pessoa = true; else ficheiros.push({ caminho, tipo: "", bytes: 0, conteudo: "", versoes: 1, pessoa: true });
      return r(200, {});
    }
    if (p === "/modo") { modo = JSON.parse(b).modo; return r(200, {}); }
    if (p.endsWith("/oauth2/v2.0/token")) {
      const f = new URLSearchParams(b);
      return f.get("client_secret") === "segredo-teste" && f.get("grant_type") === "client_credentials" ? r(200, { access_token: "tok", expires_in: 3600 }) : r(401, { error: "invalid_client" });
    }
    const m = p.match(/^\/monitor\/(\d+)$/);
    if (m) {
      const c = copias[m[1]];
      if (req.headers.authorization) return r(400, { error: { code: "tokenEnviado" } });
      if (c.modo === "falha") return r(200, { status: "failed", error: { code: "generalException" } });
      if (++c.consultas < 2) return r(202, { status: "inProgress", percentageComplete: 30 });
      pastas.add(c.caminho);
      for (const l of [pastas, modelo]) for (const x of [...l]) if (x.startsWith(`${c.de}/`)) l.add(c.caminho + x.slice(c.de.length));
      return r(202, { status: "completed", percentageComplete: 100, resourceId: id(c.caminho) });
    }
    // Endereço temporário de um ficheiro: não pode levar o token.
    const desc = p.match(/^\/descarregar\/([^/]+)$/);
    if (desc) {
      if (req.headers.authorization) return r(400, { error: { code: "tokenEnviado" } });
      const c = Buffer.from(desc[1], "base64url").toString(), f = ficheiros.find((y) => y.caminho === c);
      res.writeHead(200, { "content-type": "application/octet-stream" });
      return res.end(modelo.has(c) ? doModelo(c).dados : Buffer.from(f.conteudo, "base64"));
    }
    // Envio por partes: sem token, por ordem e com o tamanho anunciado.
    const e = p.match(/^\/envio\/(\d+)$/);
    if (e) {
      const x = envios[e[1]], [, de, ate, total] = (req.headers["content-range"] ?? "").match(/^bytes (\d+)-(\d+)\/(\d+)$/)?.map(Number) ?? [];
      if (modo === "recusa") { modo = ""; return r(503, {}); }
      if (req.headers.authorization || de !== x.bytes || ate - de + 1 !== bruto.length || (ate + 1 < total && bruto.length % 327680)) return r(400, { error: { code: "invalidRange" } });
      x.bytes += bruto.length; x.partes++; x.dados = [...(x.dados ?? []), bruto];
      if (x.bytes < total) return r(202, { nextExpectedRanges: [`${x.bytes}-`] });
      const tudo = Buffer.concat(x.dados);
      if (modelo.has(x.caminho)) { alterados.set(x.caminho, { dados: tudo, versao: doModelo(x.caminho).versao + 1 }); return r(200, {}); }
      ficheiros.push({ caminho: x.caminho, bytes: x.bytes, partes: x.partes, conteudo: tudo.toString("base64") }); return r(201, {});
    }
    if (req.headers.authorization !== "Bearer tok") return r(401, { error: { code: "InvalidAuthenticationToken" } });
    if (p === "/v1.0/sites/h2plusenergy.sharepoint.com:/sites/GESTAO:/drive") return r(200, { id: "drv" });
    const s = p.match(/^\/v1\.0\/drives\/drv\/root:\/(.+):\/createUploadSession$/);
    if (s && req.method === "POST") { envios.push({ caminho: s[1], bytes: 0, partes: 0 }); return r(200, { uploadUrl: `http://localhost:4011/envio/${envios.length - 1}` }); }
    const subst = p.match(/^\/v1\.0\/drives\/drv\/items\/([^/]+)\/createUploadSession$/);
    if (subst && req.method === "POST") {
      const c = Buffer.from(subst[1], "base64url").toString();
      if (!modelo.has(c)) return r(404, {});
      if (modo === "alterado") { modo = ""; return r(412, { error: { code: "resourceModified" } }); }
      if (req.headers["if-match"] !== `v${doModelo(c).versao}`) return r(412, { error: { code: "resourceModified" } });
      envios.push({ caminho: c, bytes: 0, partes: 0 }); return r(200, { uploadUrl: `http://localhost:4011/envio/${envios.length - 1}` });
    }
    const nome = p.match(/^\/v1\.0\/drives\/drv\/items\/([^/]+)$/);
    if (nome && req.method === "PATCH") {
      const de = Buffer.from(nome[1], "base64url").toString();
      if (!modelo.delete(de)) return r(404, {});
      modelo.add(`${de.slice(0, de.lastIndexOf("/"))}/${JSON.parse(b).name}`); return r(200, {});
    }
    const env = p.match(/^\/v1\.0\/drives\/drv\/root:\/(.+):\/content$/);
    if (env && req.method === "PUT") {
      if (modo === "recusa") { modo = ""; return r(403, { error: { code: "accessDenied" } }); }
      let c = env[1];
      if (ficheiros.some((x) => x.caminho === c)) { if (u.searchParams.get("@microsoft.graph.conflictBehavior") !== "rename") return r(409, {}); c = c.replace(/(\.\w+)$/, " 1$1"); }
      const partes = c.split("/"); for (let i = 1; i < partes.length; i++) pastas.add(partes.slice(0, i).join("/"));
      const novo = { caminho: c, tipo: req.headers["content-type"], bytes: bruto.length, conteudo: bruto.toString("base64"), versoes: 1, pessoa: false, ...(/\.txt$/.test(c) && { texto: b }) };
      ficheiros.push(novo);
      return r(201, itemFicheiro(novo));
    }
    const porId = p.match(/^\/v1\.0\/drives\/drv\/items\/([^/]+)(\/content)?$/);
    if (porId) {
      const m = !porId[2] && req.method === "GET" && comConteudo(Buffer.from(porId[1], "base64url").toString());
      if (m) return r(200, m);
      const f = ficheiros.find((x) => id(x.caminho) === porId[1]);
      if (!f) return r(404, { error: { code: "itemNotFound" } });
      if (req.method === "GET") return r(200, itemFicheiro(f));
      if (modo === "recusa") { modo = ""; return r(403, { error: { code: "accessDenied" } }); }
      Object.assign(f, { bytes: bruto.length, conteudo: bruto.toString("base64"), versoes: f.versoes + 1, pessoa: false });
      return r(200, itemFicheiro(f));
    }
    const f = p.match(/^\/v1\.0\/drives\/drv\/root:\/(.+?)(:\/children)?$/);
    if (f) {
      const x = !f[2] && ficheiros.find((y) => y.caminho === f[1]);
      if (x) return r(200, itemFicheiro(x));
      if (!pastas.has(f[1])) return r(404, { error: { code: "itemNotFound" } });
      if (!f[2]) return r(200, item(f[1]));
      const filhos = [...pastas].filter((x) => x.startsWith(`${f[1]}/`) && !x.slice(f[1].length + 1).includes("/")).map(item);
      const xs = [...modelo].filter((x) => x.slice(0, x.lastIndexOf("/")) === f[1]).map(comConteudo);
      xs.push(...ficheiros.filter((x) => x.caminho.slice(0, x.caminho.lastIndexOf("/")) === f[1] && x.conteudo).map(itemFicheiro));
      if (xs.length) return r(200, { value: [...filhos, ...xs] });
      // Duas páginas, para testar a continuação.
      if (!u.searchParams.has("pag") && filhos.length > 1) return r(200, { value: [...filhos.slice(0, 1), { name: "mapa.xlsx", file: {} }], "@odata.nextLink": `http://localhost:4011${u.pathname}?pag=2` });
      return r(200, { value: filhos.length > 1 ? filhos.slice(1) : filhos });
    }
    const c = p.match(/^\/v1\.0\/drives\/drv\/items\/([^/]+)\/copy$/);
    if (c && req.method === "POST") {
      const d = JSON.parse(b);
      copias.push({ de: Buffer.from(c[1], "base64url").toString(), caminho: `${Buffer.from(d.parentReference.id, "base64url")}/${d.name}`, consultas: 0, modo });
      modo = "";
      return r(202, {}, { location: `http://localhost:4011/monitor/${copias.length - 1}` });
    }
    r(400, { error: { code: "naoSimulado", p } });
  });
}).listen(4011, () => console.log("mock 4011"));
