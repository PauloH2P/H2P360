// Férias: feriados nacionais, dias úteis e posição dos períodos no calendário anual. Sem acesso à BD.

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (data: string) => Date.parse(`${data}T00:00:00Z`);
export const maisDias = (data: string, n: number) => iso(new Date(utc(data) + n * 864e5));

/** Domingo de Páscoa (calendário gregoriano). */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return iso(new Date(Date.UTC(ano, Math.floor(n / 31) - 1, (n % 31) + 1)));
}

/** Feriados obrigatórios em Portugal. Os municipais e o Carnaval não entram. */
export function feriados(ano: number): Map<string, string> {
  const p = pascoa(ano);
  return new Map([
    [`${ano}-01-01`, "Ano Novo"], [maisDias(p, -2), "Sexta-feira Santa"], [p, "Páscoa"], [`${ano}-04-25`, "Dia da Liberdade"],
    [`${ano}-05-01`, "Dia do Trabalhador"], [maisDias(p, 60), "Corpo de Deus"], [`${ano}-06-10`, "Dia de Portugal"], [`${ano}-08-15`, "Assunção"],
    [`${ano}-10-05`, "Implantação da República"], [`${ano}-11-01`, "Todos os Santos"], [`${ano}-12-01`, "Restauração da Independência"],
    [`${ano}-12-08`, "Imaculada Conceição"], [`${ano}-12-25`, "Natal"],
  ]);
}

/** Dias úteis entre duas datas, inclusive: segunda a sexta, sem feriados nacionais. */
export function diasUteis(inicio: string, fim: string): number {
  const f = new Map<string, string>();
  for (let a = Number(inicio.slice(0, 4)); a <= Number(fim.slice(0, 4)); a++) for (const [d, n] of feriados(a)) f.set(d, n);
  let n = 0;
  for (let d = inicio; d <= fim; d = maisDias(d, 1)) {
    const s = new Date(utc(d)).getUTCDay();
    if (s !== 0 && s !== 6 && !f.has(d)) n++;
  }
  return n;
}

/** A parte do período que cai no ano, ou null. */
export function noAno(p: { data_inicio: string; data_fim: string }, ano: number): { inicio: string; fim: string } | null {
  const inicio = p.data_inicio > `${ano}-01-01` ? p.data_inicio : `${ano}-01-01`, fim = p.data_fim < `${ano}-12-31` ? p.data_fim : `${ano}-12-31`;
  return inicio <= fim ? { inicio, fim } : null;
}

/** Posição e largura (%) de um intervalo na barra do ano. */
export function posicao(inicio: string, fim: string, ano: number): { esquerda: number; largura: number } {
  const i = utc(`${ano}-01-01`), total = utc(`${ano + 1}-01-01`) - i;
  return { esquerda: ((utc(inicio) - i) / total) * 100, largura: ((utc(fim) - utc(inicio) + 864e5) / total) * 100 };
}

/** Ano pedido no endereço, dentro de ± 5 anos do atual. */
export function anoValido(v: unknown, atual = new Date().getFullYear()): number {
  const n = typeof v === "string" && /^\d{4}$/.test(v) ? Number(v) : atual;
  return Math.abs(n - atual) <= 5 ? n : atual;
}
