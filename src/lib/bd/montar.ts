import { ErroTraducao } from "./traduzir";

/**
 * Junta as partes de um sql`...` num texto com marcas $1, $2… e a lista de valores, tal como a
 * biblioteca "postgres": aceita outros sql`...` lá dentro e as ajudas sql(objeto), sql([lista]) e sql("nome").
 */
export class Ajuda {
  constructor(readonly primeiro: unknown, readonly colunas: string[]) {}
}
export class Cru {
  constructor(readonly texto: string) {}
}
export class Json {
  constructor(readonly valor: unknown) {}
}
export interface Partes {
  readonly partes: readonly string[];
  readonly valores: readonly unknown[];
}
export const eFragmento = (v: unknown): v is Partes => typeof v === "object" && v !== null && "partes" in v && "valores" in v;

/** O SQL Server aceita 2100 parâmetros por consulta e 1000 linhas por VALUES. Acima disto as linhas vão num só parâmetro JSON. */
const MAX_VALORES = 1500;
const MAX_LINHAS = 900;

const aspas = (n: string) => n.split(".").map((p) => `"${p.replace(/"/g, "")}"`).join(".");

/** Valor de um parâmetro: listas e objetos vão como texto JSON. */
export function parametro(v: unknown): unknown {
  if (v === undefined) throw new ErroTraducao("valor undefined numa consulta");
  if (v instanceof Json) return JSON.stringify(v.valor);
  if (v === null || v instanceof Date || typeof v !== "object" || Buffer.isBuffer(v)) return v;
  return JSON.stringify(v);
}

export function montar(q: Partes): { texto: string; valores: unknown[] } {
  const valores: unknown[] = [];
  let texto = "";
  const por = (v: unknown) => `$${valores.push(parametro(v))}`;

  const ajuda = (a: Ajuda) => {
    const x = a.primeiro;
    if (typeof x === "string") return aspas(x);
    const antes = texto.replace(/\s+/g, " ").toLowerCase();
    if (/\bin $/.test(antes) || /\bin$/.test(antes)) return `(${(x as unknown[]).map(por).join(", ")})`;
    const cols = (o: object) => (a.colunas.length ? a.colunas : Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined));
    if (/\bset ?$/.test(antes)) {
      const o = x as Record<string, unknown>;
      return cols(o).map((k) => `"${k}" = ${por(o[k])}`).join(", ");
    }
    if (/\binsert into [\w".]+ ?(?:as \w+ ?)?$/.test(antes)) {
      const linhas = (Array.isArray(x) ? x : [x]) as Record<string, unknown>[];
      if (!linhas.length) throw new ErroTraducao("insert sem linhas");
      const cs = cols(linhas[0]);
      const lista = `(${cs.map((k) => `"${k}"`).join(", ")})`;
      if (linhas.length > MAX_LINHAS || linhas.length * cs.length > MAX_VALORES) {
        const dados = linhas.map((l) => Object.fromEntries(cs.map((k) => [k, plano(l[k])])));
        return `${lista} select ${cs.map((k) => `"${k}"`).join(", ")} from __linhas(${por(dados)}, ${cs.map((k) => `'${k}'`).join(", ")})`;
      }
      return `${lista} values ${linhas.map((l) => `(${cs.map((k) => por(l[k] === undefined ? null : l[k])).join(", ")})`).join(", ")}`;
    }
    throw new ErroTraducao(`sql(…) depois de «${antes.slice(-30)}»`);
  };

  const juntar = (f: Partes) => {
    f.partes.forEach((p, i) => {
      texto += p;
      if (i >= f.valores.length) return;
      const v = f.valores[i];
      if (eFragmento(v)) juntar(v);
      else if (v instanceof Cru) texto += v.texto;
      else if (v instanceof Ajuda) texto += ajuda(v);
      else texto += por(v);
    });
  };
  juntar(q);
  return { texto, valores };
}

/** Dentro do JSON com muitas linhas, uma lista ou objeto tem de ir como texto. */
function plano(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  const p = parametro(v);
  return p instanceof Date ? p.toISOString() : p;
}
