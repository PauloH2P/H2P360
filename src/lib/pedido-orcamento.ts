import { proximoCodigo } from "@/lib/fluxo";

// Pedido de orçamento recebido por email: nomes de pastas e ficheiros, número seguinte e texto do email. Sem acesso à BD nem à rede.

/** Pasta, dentro da do orçamento, onde ficam o email e os anexos do cliente. */
export const PASTA_CONSULTA = "01_ConsultasClientes";
export const PASTA_PROCESSO = "02_Processo";
export const FICHEIRO_RESUMO = "Resumo do Pedido.txt";
/** O Vercel recusa pedidos acima de 4,5 MB; a Graph quer partes múltiplas de 320 KiB. */
export const BYTES_PARTE = 10 * 320 * 1024;
export const MAX_BYTES_FICHEIRO = 500 * 1024 * 1024;
export const MAX_BYTES_EMAIL = 150 * 1024 * 1024;
export const MAX_FICHEIROS = 60;
export const MAX_TEXTO_EMAIL = 60_000;

/** Pastas por usar: "H2P99999 - ORÇ - XXXXXX - Cópia (50)". A primeira serve de modelo. */
const POR_USAR = /^H2P9{4,}\s*-\s*OR[ÇC]\s*-\s*X{3,}/i;
export const pastaModelo = (pastas: readonly string[]): string | null => pastas.find((p) => POR_USAR.test(p.normalize("NFC"))) ?? null;

/** Número a seguir ao maior que já exista na app ou no SharePoint. O H2P99999 é o modelo e não conta. */
export const numeroSeguinte = (naApp: readonly string[], pastas: readonly string[]) =>
  proximoCodigo([...naApp, ...pastas.map((p) => p.trim().toUpperCase())].filter((c) => !/^H2P9{4,}/.test(c)), "H2P");

const limpo = (t: string) => t.replace(/[/\\|:]/g, "-").replace(/["*<>?#%\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim();

/** "H2P1470 - R - ORÇ - Empreendimento": a letra é a inicial do responsável. */
export function nomePastaOrcamento(numero: string, nome: string, responsavel: string | null): string {
  const letra = responsavel?.trim().normalize("NFD")[0]?.toUpperCase();
  return `${limpo(numero)} - ${letra && /[A-Z]/.test(letra) ? `${letra} - ` : ""}ORÇ - ${limpo(nome).slice(0, 100)}`.replace(/[. ]+$/, "");
}

export type DadosResumo = {
  nome: string; cliente: string; pedido_por: string | null; contacto_email: string | null; contacto_telefone: string | null;
  data_limite: string | null; local_obra: string | null; tipo_obra: string | null;
};
const POR_CONFIRMAR = "(não indicado no pedido)";
/** O mesmo ficheiro que a equipa já guarda em 01_ConsultasClientes, com os mesmos títulos. */
export function resumoPedido(d: DadosResumo): string {
  const contacto = [d.pedido_por, d.contacto_telefone && `tel. ${d.contacto_telefone}`].filter(Boolean).join(", ");
  const linhas = [
    ["DATA DE ENTREGA", d.data_limite?.split("-").reverse().join("/")],
    ["LOCAL DA OBRA", [d.local_obra, d.nome].filter(Boolean).join(" - ")],
    ["TIPO DE OBRA", d.tipo_obra],
    ["CLIENTE", [d.cliente, contacto].filter(Boolean).join(" - ")],
    ["E-MAIL DO CLIENTE", d.contacto_email],
  ];
  return `\uFEFF${linhas.map(([t, v]) => `${t}: ${v?.replace(/\s+/g, " ") || POR_CONFIRMAR}`).join("\r\n")}\r\n`;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** Texto de um email só em HTML. Os links ficam entre < >: é onde costumam estar as peças do concurso. */
export const textoDeHtml = (html: string) => html
  .replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
  .replace(/<a\b[^>]*?href\s*=\s*["'](https?:[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "$2 &lt;$1&gt;")
  .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, "\n").replace(/<\/td>/gi, " ").replace(/<[^>]+>/g, "")
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, d, h, n) => {
    if (n) return ENTIDADES[n.toLowerCase()] ?? m;
    const c = d ? Number(d) : parseInt(h, 16);
    return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : "";
  })
  .replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Assunto sem "FW:", "RE:", "Enc.:", para propor o nome da empreitada. */
export const assuntoLimpo = (t: string) => t.replace(/^(\s*(fwd?|re|enc|rv|res|tr)\s*\.?\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();
