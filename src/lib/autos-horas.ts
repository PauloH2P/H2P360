import { diasEntre, maisDias, semAcentos } from "@/lib/distribuicao";

// Autos de horas dos subempreiteiros: contas e nomes, sem rede nem BD. Datas em "AAAA-MM-DD".
// Regras do projeto Folhas_Ponto: um Excel por obra, mês e subempreiteiro, com o período tal como vem no mapa dele.

export const MAX_DIAS_AUTO = 63;
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
export const DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
export const nomeDiaSemana = (d: string) => DIAS_SEMANA[new Date(`${d}T00:00:00Z`).getUTCDay()];

export type LinhaAuto = { data: string; funcionario: string; horas: number; valor_hora: number };
export type FuncionarioAuto = { nome: string; colaborador_id: string | null; valor_hora: number | null; horas: Record<string, number> };

/** Todos os dias do período, incluindo os que não têm trabalho. */
export const diasDoPeriodo = (inicio: string, fim: string): string[] => {
  const n = diasEntre(inicio, fim);
  return n < 0 || n >= MAX_DIAS_AUTO || Number.isNaN(n) ? [] : Array.from({ length: n + 1 }, (_, i) => maisDias(inicio, i));
};

/** Mês do auto (AAAA-MM): aquele em que o período tem mais dias. Em caso de empate, o último. */
export function mesDoAuto(inicio: string, fim: string): string {
  const conta = new Map<string, number>();
  for (const d of diasDoPeriodo(inicio, fim)) conta.set(d.slice(0, 7), (conta.get(d.slice(0, 7)) ?? 0) + 1);
  return [...conta].reduce((a, b) => (b[1] >= a[1] ? b : a), [inicio.slice(0, 7), 0] as [string, number])[0];
}
const sigla = (mes: string) => MESES[Number(mes.slice(5)) - 1];
/** "2026-11 NOV" */
export const pastaDoMes = (mes: string) => `${mes} ${sigla(mes)}`;
/** "NOV26" */
export const mesCurto = (mes: string) => `${sigla(mes)}${mes.slice(2, 4)}`;

export const nomeExcelAuto = (a: { obra: string; obra_nome: string; empresa: string; inicio: string; fim: string }) =>
  `${a.obra} - ${a.obra_nome}_${mesCurto(mesDoAuto(a.inicio, a.fim))}_${a.empresa}`;

const cent = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export const totalLinha = (l: Pick<LinhaAuto, "horas" | "valor_hora">) => cent(l.horas * l.valor_hora);
export const totaisAuto = (linhas: readonly LinhaAuto[]) => ({
  horas: cent(linhas.reduce((t, l) => t + l.horas, 0)), valor: cent(linhas.reduce((t, l) => t + totalLinha(l), 0)),
});

/** Uma entrada por dia do período, com as linhas desse dia (nenhuma, se não houve trabalho). */
export const porDia = <L extends { data: string }>(inicio: string, fim: string, linhas: readonly L[]) =>
  diasDoPeriodo(inicio, fim).map((data) => ({ data, linhas: linhas.filter((l) => l.data === data) }));

export const chaveNome = (nome: string) => semAcentos(nome).replace(/\s+/g, " ").trim();
