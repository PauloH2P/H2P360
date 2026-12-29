// Vocabulário de obras, empresas, documentos e horas (usado no servidor e no browser).

export const ESTADOS_OBRA: Record<string, string> = {
  em_preparacao: "Em preparação",
  em_curso: "Em curso",
  suspensa: "Suspensa",
  concluida: "Concluída",
  fechada: "Fechada",
};

/** Trabalhos a mais: só os aprovados contam no valor da obra. */
export const ESTADOS_TM = { por_aprovar: "Por aprovar", aprovado: "Aprovado", recusado: "Recusado" } as const;

export const TIPOS_REGISTO: Record<string, string> = {
  obra: "Obra",
  ferias: "Férias",
  falta: "Falta",
  baixa: "Baixa",
  formacao: "Formação",
  feriado: "Feriado",
};

/** Os 9 campos de horas da h2pwebapp: dia útil, sábado e domingo × normal, extra e noturna. */
export const CAMPOS_HORAS = [
  { campo: "h_normal", dia: "Dia útil", tipo: "Normais" },
  { campo: "h_extra", dia: "Dia útil", tipo: "Extra" },
  { campo: "h_noturna", dia: "Dia útil", tipo: "Noturnas" },
  { campo: "h_sab", dia: "Sábado", tipo: "Normais" },
  { campo: "h_sab_extra", dia: "Sábado", tipo: "Extra" },
  { campo: "h_sab_noturna", dia: "Sábado", tipo: "Noturnas" },
  { campo: "h_dom", dia: "Domingo", tipo: "Normais" },
  { campo: "h_dom_extra", dia: "Domingo", tipo: "Extra" },
  { campo: "h_dom_noturna", dia: "Domingo", tipo: "Noturnas" },
] as const;
export type CampoHoras = (typeof CAMPOS_HORAS)[number]["campo"];
export type Horas = Record<CampoHoras, number>;

export type Fatores = Record<CampoHoras, number>;
/**
 * Acréscimo de cada tipo de hora sobre o valor/hora. Os valores em uso estão na tabela fatores_horas
 * e editam-se em BACKOFFICE > Acréscimos das horas; estes são os de origem (decisão do Paulo, 2026-12-20).
 */
export const FATORES_PADRAO: Fatores = {
  h_normal: 1, h_extra: 1.38, h_noturna: 1.38, h_sab: 1.5, h_sab_extra: 1.5, h_sab_noturna: 1.5, h_dom: 1.5, h_dom_extra: 1.5, h_dom_noturna: 1.5,
};

export const totalHoras = (h: Partial<Horas>) => CAMPOS_HORAS.reduce((t, c) => t + (Number(h[c.campo]) || 0), 0);

/** Normais, extra e noturnas de um ou mais registos, juntando dia útil, sábado e domingo. */
export const horasPorTipo = (regs: Partial<Horas>[]) =>
  (["Normais", "Extra", "Noturnas"] as const).map((t) => regs.reduce((s, h) => s + CAMPOS_HORAS.reduce((x, c) => x + (c.tipo === t ? Number(h[c.campo]) || 0 : 0), 0), 0));

/** "8 + 2 + 1": normais + extra + noturnas, sem os zeros do fim ("8", "8 + 2", "0 + 0 + 4"). */
export function horasSeparadas(regs: Partial<Horas>[]): string {
  const p = horasPorTipo(regs);
  while (p.length > 1 && !p.at(-1)) p.pop();
  return p.map(horasPt).join(" + ");
}

export function custoHoras(h: Partial<Horas>, custoHora: number | null, fatores: Fatores = FATORES_PADRAO): number | null {
  if (custoHora == null) return null;
  const ponderadas = CAMPOS_HORAS.reduce((t, c) => t + (Number(h[c.campo]) || 0) * fatores[c.campo], 0);
  return Math.round(ponderadas * custoHora * 100) / 100;
}

/** Validade de um documento: expirado, expira em 30 dias ou menos, em dia, ou sem validade. */
export type EstadoDoc = "expirado" | "a_expirar" | "ok" | "sem_validade";
export const NOMES_ESTADO_DOC: Record<EstadoDoc, string> = {
  expirado: "Expirado", a_expirar: "A expirar", ok: "Em dia", sem_validade: "Sem validade",
};
export const DIAS_AVISO = 30;

export function estadoDocumento(validade: string | null, hoje = new Date(), dias = DIAS_AVISO): EstadoDoc {
  if (!validade) return "sem_validade";
  const h = hoje.toISOString().slice(0, 10);
  if (validade < h) return "expirado";
  const limite = new Date(hoje.getTime() + dias * 86400000).toISOString().slice(0, 10);
  return validade <= limite ? "a_expirar" : "ok";
}

/** NIF português: 9 dígitos com dígito de controlo (módulo 11). */
export function nifValido(nif: string): boolean {
  if (!/^[0-9]{9}$/.test(nif)) return false;
  const soma = nif.slice(0, 8).split("").reduce((t, d, i) => t + Number(d) * (9 - i), 0);
  const resto = soma % 11;
  const controlo = resto < 2 ? 0 : 11 - resto;
  return controlo === Number(nif[8]);
}

const fmtEuro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
export const euro = (v: number | null | undefined) => (v == null ? "—" : fmtEuro.format(v));
export const horasPt = (v: number) => v.toLocaleString("pt-PT", { maximumFractionDigits: 2 });

/** Mês "AAAA-MM": o pedido, se for válido e dentro de ± 2 anos, senão o atual. */
export function mesValido(v: unknown, hoje = new Date()): string {
  const atual = hoje.toISOString().slice(0, 7);
  if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return atual;
  const ano = Number(v.slice(0, 4));
  return Math.abs(ano - hoje.getFullYear()) <= 2 ? v : atual;
}

export function diasDoMes(mes: string): string[] {
  const [a, m] = mes.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
}

/** 0 = domingo … 6 = sábado. */
export const diaSemana = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay();

/** Campos de horas normais, extra e noturnas para o dia da semana da data (dia útil, sábado ou domingo). */
export function camposDoDia(data: string): [CampoHoras, CampoHoras, CampoHoras] {
  const d = diaSemana(data);
  return d === 6 ? ["h_sab", "h_sab_extra", "h_sab_noturna"] : d === 0 ? ["h_dom", "h_dom_extra", "h_dom_noturna"] : ["h_normal", "h_extra", "h_noturna"];
}

/** Semanas do mês (segunda a domingo) para a vista de calendário; null = dia de outro mês. */
export function semanasDoMes(mes: string): (string | null)[][] {
  const dias = diasDoMes(mes);
  const antes = (diaSemana(dias[0]) + 6) % 7;
  const celulas: (string | null)[] = [...Array(antes).fill(null), ...dias];
  while (celulas.length % 7) celulas.push(null);
  return Array.from({ length: celulas.length / 7 }, (_, i) => celulas.slice(i * 7, i * 7 + 7));
}
