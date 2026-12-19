import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash, type ScryptOptions } from "node:crypto";
import bcrypt from "bcryptjs";

/**
 * Hash de passwords com scrypt (recomendação OWASP: N=2^17, r=8, p=1), sal aleatório por password.
 * Formato guardado: scrypt$<logN>$<r>$<p>$<sal base64url>$<hash base64url>
 * Hashes antigos do Supabase (bcrypt, "$2…") são aceites uma vez e trocados por scrypt no login.
 */
const LOG_N = 17;
const R = 8;
const P = 1;
const TAMANHO = 64;

function scrypt(password: string, sal: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const opcoes: ScryptOptions = { N: 2 ** logN, r, p, maxmem: 256 * 1024 * 1024 };
  return new Promise((ok, falha) =>
    scryptCb(password.normalize("NFKC"), sal, TAMANHO, opcoes, (e, chave) => (e ? falha(e) : ok(chave))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const sal = randomBytes(16);
  const h = await scrypt(password, sal, LOG_N, R, P);
  return ["scrypt", LOG_N, R, P, sal.toString("base64url"), h.toString("base64url")].join("$");
}

/** Hash fictício para gastar o mesmo tempo quando o email não existe (não revela que contas existem). */
let ficticio: Promise<string> | null = null;
export const hashFicticio = () => (ficticio ??= hashPassword(randomBytes(16).toString("hex")));

export async function verificarPassword(password: string, guardado: string): Promise<boolean> {
  if (guardado.startsWith("$2")) return bcrypt.compare(password, guardado);
  const partes = guardado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, logN, r, p, sal, hash] = partes;
  const esperado = Buffer.from(hash, "base64url");
  const obtido = await scrypt(password, Buffer.from(sal, "base64url"), Number(logN), Number(r), Number(p));
  return obtido.length === esperado.length && timingSafeEqual(obtido, esperado);
}

/** true se o hash deve ser refeito (formato antigo ou parâmetros mais fracos que os atuais). */
export function precisaRehash(guardado: string): boolean {
  if (!guardado.startsWith("scrypt$")) return true;
  const [, logN, r, p] = guardado.split("$");
  return Number(logN) < LOG_N || Number(r) < R || Number(p) < P;
}

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const COMUNS = new Set([
  "1234567890", "12345678910", "0123456789", "password123", "passw0rd123", "qwertyuiop", "abcdefghij",
  "h2plus2024", "h2plus2025", "h2plus2026", "h2p3602026", "benfica123", "portugal123", "aaaaaaaaaa",
]);

/** Regras da password. Devolve a mensagem de erro, ou null se for aceitável. */
export function problemaPassword(password: string, email?: string | null): string | null {
  if (password.length < PASSWORD_MIN) return `A password tem de ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `A password não pode ter mais de ${PASSWORD_MAX} caracteres.`;
  const baixa = password.toLowerCase();
  if (COMUNS.has(baixa) || /^(.)\1+$/.test(password)) return "Essa password é demasiado comum. Escolha outra.";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && baixa.includes(local)) return "A password não pode conter o seu email.";
  return null;
}

/**
 * Verifica se a password aparece em fugas de dados conhecidas (Have I Been Pwned, k-anonimato:
 * só os 5 primeiros caracteres do SHA-1 saem do servidor). Se o serviço não responder, não bloqueia.
 */
export async function passwordVazada(password: string): Promise<boolean> {
  try {
    const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "User-Agent": "h2p360-password-check" },
      signal: AbortSignal.timeout(2500),
    });
    if (!r.ok) return false;
    const texto = await r.text();
    return texto.split("\n").some((l) => {
      const [sufixo, n] = l.trim().split(":");
      return sufixo === sha1.slice(5) && Number(n) > 0;
    });
  } catch {
    return false;
  }
}
