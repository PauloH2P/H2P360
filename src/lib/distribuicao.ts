// Distribuição dos funcionários pelas obras: contas de datas e de nomes, sem rede nem BD. Datas em "AAAA-MM-DD".

const DIA = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

export const maisDias = (d: string, n: number) => new Date(ms(d) + n * DIA).toISOString().slice(0, 10);
export const diasEntre = (de: string, ate: string) => Math.round((ms(ate) - ms(de)) / DIA);
export const eFimDeSemana = (d: string) => [0, 6].includes(new Date(ms(d)).getUTCDay());

/** Segunda-feira da semana de uma data. */
export const segundaDe = (d: string) => maisDias(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));

/** Número da semana (ISO 8601, o usado em Portugal): a semana pertence ao ano da sua quinta-feira. */
export function numeroSemana(d: string): number {
  const quinta = maisDias(segundaDe(d), 3);
  return 1 + Math.floor(diasEntre(`${quinta.slice(0, 4)}-01-01`, quinta) / 7);
}

export type Semana = { segunda: string; numero: number; dias: string[] };
export const semanasDesde = (segunda: string, n: number, comFds: boolean): Semana[] =>
  Array.from({ length: n }, (_, i) => {
    const s = maisDias(segunda, i * 7);
    return { segunda: s, numero: numeroSemana(s), dias: Array.from({ length: comFds ? 7 : 5 }, (_, j) => maisDias(s, j)) };
  });

/** Dias a preencher ao largar num dia: a semana de trabalho, ou só esse dia (sempre só ele ao fim de semana). */
export const diasALargar = (dia: string, semanaInteira: boolean) =>
  semanaInteira && !eFimDeSemana(dia) ? Array.from({ length: 5 }, (_, i) => maisDias(segundaDe(dia), i)) : [dia];

/** Primeiro e último nome, para caber no cartão. */
export function nomeCurto(nome: string): string {
  const p = nome.trim().split(/\s+/);
  return p.length > 2 ? `${p[0]} ${p.at(-1)}` : p.join(" ");
}

export const semAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Um cartão num dia: de um funcionário ou de uma empresa inteira (só um dos dois ids vem preenchido). */
export type Alocacao = { id: string; data: string; obra_id: string; colaborador_id: string | null; empresa_id: string | null };
export const mesmoCartao = (a: Pick<Alocacao, "colaborador_id" | "empresa_id">, b: Pick<Alocacao, "colaborador_id" | "empresa_id">) =>
  a.colaborador_id === b.colaborador_id && a.empresa_id === b.empresa_id;
/** O que muda de sítio ao arrastar um cartão: esse dia, ou os dias desse funcionário ou empresa nessa obra e semana. */
export function alocacoesDoCartao(todas: Alocacao[], a: Alocacao, semanaInteira: boolean): Alocacao[] {
  if (!semanaInteira || eFimDeSemana(a.data)) return [a];
  const s = segundaDe(a.data);
  return todas.filter((x) => mesmoCartao(x, a) && x.obra_id === a.obra_id && segundaDe(x.data) === s && !eFimDeSemana(x.data));
}
