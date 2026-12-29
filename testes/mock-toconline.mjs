#!/usr/bin/env node
// Simula o login, as séries e os documentos de venda (2 por página) do TOConline (porta 4012). Uso: TOCONLINE_URL_TESTE=http://localhost:4012
import http from "node:http";
const RETORNO = process.env.RETORNO ?? "https://oauth.pstmn.io/v1/callback"; // o 2.º que a app tenta
const doc = (id, document_type, document_no, date, net_total, mais) => ({ id: String(id), type: "commercial_sales_documents", attributes: { document_type, document_no, date, status: 1, net_total, gross_total: net_total * 1.23, pending_total: 0, customer_business_name: "Cliente Teste SA", customer_tax_registration_number: "501442600", ...mais } });
const VENDAS = [
  doc(1, "FT", "FT 2026/1", "2026-10-31", 500, { external_reference: "IE300 Auto 1" }), doc(2, "FT", "FT 2026/2", "2026-11-30", 260, { notes: "Obra IE-300, auto n.º 2", pending_total: 319.8 }),
  doc(3, "NC", "NC 2026/1", "2026-11-30", 50, { external_reference: "IE300" }), doc(4, "FT", "FT 2026/3", "2026-12-10", 1000, {}), doc(5, "FT", "FT 2026/4", "2026-12-11", 70, { external_reference: "IE999" }),
];
http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const u = new URL(req.url, "http://localhost:4012");
    const r = (s, d, h = {}) => { res.writeHead(s, { "content-type": "application/json", ...h }); res.end(JSON.stringify(d)); };
    if (u.pathname === "/oauth/auth") {
      // Como na conta da H2P: outro endereço de retorno dá 302 com erro e sem código.
      if (u.searchParams.get("redirect_uri") !== RETORNO) return r(302, {}, { location: "/oauth/erro?error=redirect_uri_mismatch" });
      return u.searchParams.get("client_id") === "cliente-teste" && u.searchParams.get("scope") === "commercial"
        ? r(302, {}, { location: `${u.searchParams.get("redirect_uri")}?code=codigo-1` }) : r(400, { error: "invalid_client" });
    }
    if (u.pathname === "/oauth/token") {
      const f = new URLSearchParams(b), basic = Buffer.from("cliente-teste:segredo-toc").toString("base64");
      return req.method === "POST" && req.headers.authorization === `Basic ${basic}` && f.get("code") === "codigo-1" && f.get("grant_type") === "authorization_code"
        ? r(200, { access_token: "tok", expires_in: 14400, refresh_token: "ref", token_type: "Bearer" }) : r(401, { error: "invalid_client" });
    }
    if (req.headers.authorization !== "Bearer tok") return r(401, {});
    if (req.method === "GET" && u.pathname === "/api/commercial_document_series") {
      return r(200, { data: [{ id: "1", type: "commercial_document_series", attributes: { document_type: "FT", prefix: "2026", active: true } }, { id: "2", type: "commercial_document_series", attributes: { document_type: "GT", prefix: "OBRAS26", active: true } }] });
    }
    if (req.method === "GET" && u.pathname === "/api/commercial_sales_documents" && u.searchParams.get("filter[status]") === "1") {
      const n = Number(u.searchParams.get("page[number]") ?? 1);
      return r(200, { data: VENDAS.slice((n - 1) * 2, n * 2) });
    }
    r(404, {});
  });
}).listen(4012, () => console.log("mock 4012"));
