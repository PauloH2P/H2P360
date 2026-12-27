/** Dados de uma entidade vindos do NIF.PT, já com os nomes dos campos da app. */
export type DadosNif = {
  nif: string;
  nome: string;
  morada: string | null;
  codigo_postal: string | null;
  localidade: string | null;
  email: string | null;
  telefone: string | null;
  cae: string | null;
  atividade: string | null;
  /** true = ativa; false = cessada/inativa; null = o NIF.PT não diz. */
  ativa: boolean | null;
};

const texto = (v: unknown, max = 300): string | null => {
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

const primeiro = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);

/**
 * Converte a resposta JSON do NIF.PT (https://www.nif.pt/api/) para os campos da app.
 * Devolve null se o NIF não vier nos registos (não encontrado ou sem créditos).
 */
export function converterRespostaNifPt(nif: string, resposta: unknown): DadosNif | null {
  const registos = (resposta as { records?: unknown })?.records;
  if (!registos || typeof registos !== "object") return null;
  const e = (registos as Record<string, unknown>)[nif] as Record<string, unknown> | undefined;
  if (!e || typeof e !== "object") return null;
  const nome = texto(e.title, 200);
  if (!nome) return null;
  const pc4 = texto(e.pc4), pc3 = texto(e.pc3);
  const cp = pc4 && pc3 && /^\d{4}$/.test(pc4) && /^\d{3}$/.test(pc3) ? `${pc4}-${pc3}` : null;
  const contactos = (e.contacts ?? {}) as Record<string, unknown>;
  const email = texto(primeiro(contactos.email), 200);
  const telefone = texto(primeiro(contactos.phone), 30)?.replace(/[^0-9 +()-]/g, "").trim() || null;
  const estado = texto(e.status)?.toLowerCase() ?? null;
  return {
    nif,
    nome,
    morada: texto(e.address),
    codigo_postal: cp,
    localidade: texto(e.city, 100),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    telefone,
    cae: texto(primeiro(e.cae), 20),
    atividade: texto(e.activity, 500),
    ativa: estado == null ? null : estado === "active" || estado === "ativa" || estado === "activo" || estado === "ativo",
  };
}

/** Mensagem de erro que o NIF.PT devolve (ex.: sem créditos), se houver. */
export function erroNifPt(resposta: unknown): string | null {
  const r = resposta as { result?: unknown; message?: unknown };
  return r?.result === "error" ? (texto(r.message) ?? "erro") : null;
}

/** Mensagem para o utilizador quando o NIF.PT responde com erro; null = simplesmente não tem dados para o NIF. */
export function avisoErroNifPt(resposta: unknown): string | null {
  const erro = erroNifPt(resposta);
  if (!erro) return null;
  if (/\bkey\b/i.test(erro)) return "A chave do NIF.PT não é válida ou ainda não foi ativada. Confirme-a em BACKOFFICE → Configurações.";
  if (/cr[eé]dit|limit/i.test(erro)) return "O limite de pesquisas do NIF.PT foi atingido (grátis: 1 por minuto, 10 por hora, 100 por dia). Tente mais tarde ou preencha à mão.";
  return null;
}
