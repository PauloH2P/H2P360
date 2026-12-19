import { createHash, randomBytes } from "node:crypto";

/** Token aleatório de 256 bits, seguro para URL e cookies. */
export const gerarToken = () => randomBytes(32).toString("base64url");

/** Na base de dados guarda-se só o SHA-256 do token: uma fuga da BD não dá sessões nem links válidos. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Formato esperado de um token (evita consultas com lixo). */
export const tokenValido = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);
