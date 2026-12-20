import { z } from "zod";

/**
 * Validação no servidor de tudo o que chega dos formulários.
 * O browser pode ser contornado; estas regras não.
 */
const limpar = (v: unknown) => (typeof v === "string" ? v.trim() : v);
const vazioNull = (v: unknown) => {
  const t = limpar(v);
  return t === "" || t === undefined ? null : t;
};

/** Texto opcional, com tamanho máximo; "" passa a null. Remove caracteres de controlo. */
export const textoOpc = (max = 500) =>
  z.preprocess(vazioNull, z.string().max(max, `Máximo ${max} caracteres.`).transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")).nullable());

export const textoObrig = (max = 200, msg = "Campo obrigatório.") =>
  z.preprocess(limpar, z.string({ error: msg }).min(1, msg).max(max, `Máximo ${max} caracteres.`));

export const uuid = z.preprocess(limpar, z.guid("Identificador inválido."));
export const uuidOpc = z.preprocess(vazioNull, z.guid("Identificador inválido.").nullable());

export const emailOpc = z.preprocess(
  (v) => (vazioNull(v) as string | null)?.toLowerCase() ?? null,
  z.email("Email inválido.").max(254).nullable(),
);
export const email = z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Email inválido.").max(254));

export const dataOpc = z.preprocess(
  vazioNull,
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .refine((s) => !Number.isNaN(Date.parse(s)) && s >= "1950-01-01" && s <= "2100-12-31", "Data inválida.")
    .nullable(),
);

/** Inteiro (km): aceita "123 456" ou "123.456". Entre 0 e 5 000 000. */
export const kmOpc = z.preprocess((v) => {
  const s = String(v ?? "").replace(/[\s.]/g, "");
  return s === "" ? null : Number(s);
}, z.number({ error: "Número inválido." }).int("Tem de ser um número inteiro.").min(0, "Não pode ser negativo.").max(5_000_000, "Valor demasiado alto.").nullable());

/** Valor em euros: aceita "12,50" ou "12.50". Entre 0 e 1 000 000, com 2 casas decimais. */
export const euroOpc = z.preprocess((v) => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  return s === "" ? null : Number(s);
}, z.number({ error: "Valor inválido." }).min(0, "O custo não pode ser negativo.").max(1_000_000, "Valor demasiado alto.")
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use no máximo 2 casas decimais.")
  .nullable());

export const enumDe = <T extends string>(valores: readonly T[], padrao?: T) =>
  z.preprocess((v) => (vazioNull(v) ?? padrao), z.enum(valores as [T, ...T[]], { error: "Opção inválida." }));

/** Lê um FormData com um esquema. Devolve os dados ou a primeira mensagem de erro. */
export function lerForm<S extends z.ZodType>(esquema: S, fd: FormData): { ok: true; dados: z.infer<S> } | { ok: false; erro: string } {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (!k.startsWith("$ACTION")) obj[k] = v;
  const r = esquema.safeParse(obj);
  if (r.success) return { ok: true, dados: r.data };
  const i = r.error.issues[0];
  return { ok: false, erro: i?.message ?? "Dados inválidos." };
}

/** Número decimal opcional ("1 234,5" ou "1234.5"), com limites e casas decimais. */
export const decimalOpc = (min: number, max: number, casas: number, nome = "Valor") => z.preprocess((v) => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  return s === "" ? null : Number(s);
}, z.number({ error: `${nome} inválido.` }).min(min, `${nome} abaixo do mínimo (${min}).`).max(max, `${nome} demasiado alto.`)
  .refine((n) => Math.abs(n * 10 ** casas - Math.round(n * 10 ** casas)) < 1e-6, `Use no máximo ${casas} casas decimais.`)
  .nullable());

/** NIF português: 9 dígitos com dígito de controlo válido. */
export function nifValido(nif: string) {
  if (!/^[0-9]{9}$/.test(nif)) return false;
  const soma = [...nif.slice(0, 8)].reduce((s, d, i) => s + Number(d) * (9 - i), 0);
  const ctrl = 11 - (soma % 11);
  return (ctrl >= 10 ? 0 : ctrl) === Number(nif[8]);
}
/** IBAN: país + 2 dígitos de controlo + conta, verificado pelo módulo 97 (ISO 13616). */
export function ibanValido(iban: string) {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("PT") && iban.length !== 25) return false;
  const num = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
  let resto = 0;
  for (const d of num) resto = (resto * 10 + Number(d)) % 97;
  return resto === 1;
}

export const nifOpc = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\s/g, "").replace(/^PT/i, "") : v) || null,
  z.string().refine(nifValido, "NIF inválido.").nullable(),
);
