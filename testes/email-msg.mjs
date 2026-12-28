// Gera um email do Outlook (.msg) com dados fictícios, para testar a leitura sem guardar emails reais no repositório.
import { burn } from "@kenjiuno/msgreader/lib/Burner.js";

const PASTA = 1, FICHEIRO = 2, RAIZ = 5;
const utf16 = (t) => new Uint8Array(Buffer.from(t, "utf16le"));

/** @param {{ assunto: string, de: string, deEmail: string, data: string, texto: string, anexos?: { nome: string, dados: Uint8Array, cid?: string, escondido?: boolean }[] }} email */
export function gerarMsg({ assunto, de, deEmail, data, texto, anexos = [] }) {
  const e = [{ name: "Root Entry", type: RAIZ, length: 0, children: [] }];
  const junta = (pai, x) => { e.push(x); e[pai].children.push(e.length - 1); return e.length - 1; };
  const fluxo = (pai, nome, dados) => junta(pai, { name: nome, type: FICHEIRO, length: dados.length, binaryProvider: () => dados });
  const props = (cabecalho, lista) => {
    const b = Buffer.alloc(cabecalho + lista.length * 16);
    lista.forEach(([tag, escreve], i) => { b.writeUInt32LE(tag, cabecalho + i * 16); b.writeUInt32LE(6, cabecalho + i * 16 + 4); escreve(b, cabecalho + i * 16 + 8); });
    return new Uint8Array(b);
  };
  fluxo(0, "__properties_version1.0", props(32, [[0x0e060040, (b, o) => b.writeBigUInt64LE((BigInt(Date.parse(data)) + 11644473600000n) * 10000n, o)]]));
  for (const [tag, v] of [["001A", "IPM.Note"], ["0037", assunto], ["0C1A", de], ["5D01", deEmail], ["1000", texto]]) fluxo(0, `__substg1.0_${tag}001F`, utf16(v));
  anexos.forEach((a, i) => {
    const p = junta(0, { name: `__attach_version1.0_#${i.toString(16).padStart(8, "0")}`, type: PASTA, length: 0, children: [] });
    fluxo(p, "__properties_version1.0", props(8, [[0x37050003, (b, o) => b.writeUInt32LE(1, o)], ...(a.escondido ? [[0x7ffe000b, (b, o) => b.writeUInt32LE(1, o)]] : [])]));
    fluxo(p, "__substg1.0_3707001F", utf16(a.nome));
    if (a.cid) fluxo(p, "__substg1.0_3712001F", utf16(a.cid));
    fluxo(p, "__substg1.0_37010102", a.dados);
  });
  return Buffer.from(burn(e));
}
