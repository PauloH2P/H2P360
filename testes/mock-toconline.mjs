#!/usr/bin/env node
// Simula o login e as séries do TOConline (porta 4012). Uso: TOCONLINE_URL_TESTE=http://localhost:4012
import http from "node:http";
http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const u = new URL(req.url, "http://localhost:4012");
    const r = (s, d, h = {}) => { res.writeHead(s, { "content-type": "application/json", ...h }); res.end(JSON.stringify(d)); };
    if (u.pathname === "/oauth/auth") {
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
    r(404, {});
  });
}).listen(4012, () => console.log("mock 4012"));
