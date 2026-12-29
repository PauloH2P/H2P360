// Regras da ligação ao TOConline sem rede nem BD: servem ações e testes. API: https://api-docs.toconline.pt

/** Endereço dos «Dados API» do TOConline, sem barra final. Null se não for https de toconline.pt: é para lá que segue o segredo. */
export function enderecoTOConline(texto: string, teste?: string): string | null {
  let u: URL;
  try { u = new URL(texto.trim()); } catch { return null; }
  if (u.username || u.password || u.search || u.hash) return null;
  const local = !!teste && u.origin === new URL(teste).origin;
  if (!local && (u.protocol !== "https:" || u.port || !/(^|\.)toconline\.pt$/i.test(u.hostname))) return null;
  return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
}

/** Os recursos ficam em <API_URL>/api/…; aceita o endereço com ou sem o /api no fim. */
export const urlRecurso = (api: string, recurso: string) => `${api.replace(/\/api$/, "")}/api/${recurso}`;

export type SerieTOConline = { tipo: string; nome: string };

/** Séries ativas da resposta de commercial_document_series (JSON:API, ou os campos à vista). Null se não for uma lista. */
export function lerSeries(corpo: unknown): SerieTOConline[] | null {
  const lista = Array.isArray(corpo) ? corpo : (corpo as { data?: unknown } | null)?.data;
  if (!Array.isArray(lista)) return null;
  return lista.flatMap((x) => {
    const a = (x?.attributes ?? x) as { document_type?: unknown; prefix?: unknown; active?: unknown } | null;
    if (typeof a?.document_type !== "string" || a.active === false) return [];
    return [{ tipo: a.document_type, nome: String(a.prefix ?? "") }];
  });
}

/** Código, ou motivo da recusa, no endereço para onde o TOConline reencaminha. O motivo vai para os registos: só letras e _. */
export function lerAutorizacao(location: string | null, base: string): { codigo: string | null; erro: string | null } {
  let p: URLSearchParams;
  try { p = new URL(location ?? "", base).searchParams; } catch { return { codigo: null, erro: null }; }
  return { codigo: p.get("code") || null, erro: p.get("error")?.replace(/[^a-z_]/gi, "").slice(0, 40) || null };
}
