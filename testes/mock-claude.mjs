#!/usr/bin/env node
// Uso: node testes/mock-claude.mjs (porta 4010); arrancar a app com ANTHROPIC_BASE_URL=http://localhost:4010 ANTHROPIC_API_KEY=sk-ant-teste-...
import http from "node:http";
// Simula a API do Claude: devolve sempre a mesma leitura (para testes da zona de largar ficheiros).
let ultimo = null;
http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    if (req.url === "/ultimo") { res.end(JSON.stringify(ultimo)); return; }
    ultimo = { url: req.url, headers: req.headers, body: JSON.parse(b || "{}") };
    const mapa = b.includes("Linhas do mapa (n | artigo");
    // Documentos QAS: o "PDF" de teste traz a leitura em JSON depois do cabeçalho; sem JSON, simula conta sem saldo.
    const qas = b.includes("Tipos de documento (código");
    const doQas = qas && Buffer.from(ultimo.body.messages[0].content[0].source.data, "base64").toString().split("\n")[1];
    if (qas && !doQas?.startsWith("{")) {
      res.writeHead(400, { "content-type": "application/json" });
      return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } }));
    }
    const horas = b.includes("Mapa de horas de um subempreiteiro");
        const pedido = b.includes("Extrai os dados deste pedido de orçamento");
    const leitura = horas ? {
      empresa_nome: "VOLT SUL", obra: "IE117", inicio: "2026-10-26", fim: "2026-11-25", total_horas: 24, total_valor: 340, avisos: ["Dia 28 pouco legível."],
      funcionarios: [
        { nome: "rui paz", valor_hora: null, dias: [{ data: "2026-10-26", horas: 8 }, { data: "2026-10-27", horas: 7.5 }] },
        { nome: "Ana Sá", valor_hora: 14, dias: [{ data: "2026-10-26", horas: 8 }] },
      ],
    } : pedido ? {
      obra: "Hotel do Mar", cliente_nome: b.includes("NOVO CLIENTE") ? "Construções Fictícias, Lda" : "CLIENTE PASTAS, S.A.", cliente_nif: null, contacto_nome: "Ana Sá", contacto_email: "ana@obras.example", contacto_telefone: "220 000 000",
      data_pedido: "2026-12-28", data_limite: "2027-01-29", local_obra: "Rua do Teste, Porto", tipo_obra: "Hotel", notas: "Esclarecimentos até 15/01/2027.", avisos: ["O ano da data limite não está escrito."],
    } : qas ? { de_quem: null, tipo_codigo: null, trabalhador_nome: null, trabalhador_nif: null, empresa_nome: null, empresa_nif: null, obra: null,
      descricao: null, data_emissao: null, data_validade: null, ficha: [], avisos: [], ...JSON.parse(doQas) } : mapa ? {
      fornecedor_nome: "CABOS SUL", fornecedor_nif: null, numero_documento: "S-12", total_sem_iva: 370, observacoes: "Entrega 5 dias",
      linhas: [{ n: 1, preco_unitario: 1.3 }, { n: 2, preco_unitario: 4.8 }, { n: 99, preco_unitario: 1 }], sem_correspondencia: ["Portes"], avisos: ["Confirmar marca."],
    } : {
      tipo_documento: "proposta", entidade_nome: "FORNECEDOR TESTE, LDA", entidade_nif: null, numero_documento: "PROP 2026/77", data: "2026-12-18",
      obra: "Obra IE117", observacoes: "Prazo de entrega: 5 dias úteis", total_sem_iva: 290, total_com_iva: 356.7,
      linhas: [
        { referencia: "CAB-3G2,5", designacao: "Cabo 3G2,5", quantidade: 100, unidade: "m", preco_unitario: 2, desconto_pct: 10, iva_pct: 23 },
        { referencia: "X-999", designacao: "Calha técnica 60x40", quantidade: 10, unidade: "M", preco_unitario: 11, desconto_pct: 0, iva_pct: 23 },
      ],
      avisos: ["Página 2 com pouca qualidade."],
    };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "msg_teste", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text: JSON.stringify(leitura) }], usage: { input_tokens: 10, output_tokens: 10 } }));
  });
}).listen(4010, () => console.log("mock 4010"));
