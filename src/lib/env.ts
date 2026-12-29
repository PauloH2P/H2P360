import "server-only";
import { z } from "zod";

/**
 * Variáveis de ambiente, verificadas no arranque do primeiro pedido.
 * Se faltar alguma obrigatória, a app falha logo com uma mensagem clara (sem mostrar valores).
 */
const esquema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().regex(/^(postgres(ql)?|sqlserver):\/\//, "tem de começar por postgres:// ou sqlserver://"),
  /** Endereço público da app, ex.: https://h2p360.h2p.pt (usado nos links de email; nunca se confia no Host do pedido). */
  APP_URL: z.url(),
  DATABASE_SSL: z.enum(["require", "disable"]).optional(),
  /** Opcional: SMTP para enviar links de redefinição e alertas. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  /** Opcional: email que recebe alertas de segurança críticos. */
  ALERTA_EMAIL: z.email().optional(),
  /** Opcional: origens extra autorizadas a chamar /api (CORS), separadas por vírgulas. */
  CORS_ORIGENS: z.string().optional(),
  /** Opcional: chave da API do NIF.PT para preencher clientes e fornecedores a partir do NIF. */
  NIFPT_API_KEY: z.string().min(8).max(200).optional(),
  /** Opcional: chave da API do Claude para ler propostas, guias e faturas largadas em Documentos. */
  ANTHROPIC_API_KEY: z.string().min(20).max(300).optional(),
  /** Opcional: aplicação registada no Microsoft Entra, para criar as pastas das obras no SharePoint. */
  M365_TENANT_ID: z.string().max(200).optional(),
  M365_CLIENT_ID: z.string().max(200).optional(),
  M365_CLIENT_SECRET: z.string().max(500).optional(),
  /** Só para testes: endereço que substitui os da Microsoft. */
  M365_URL_TESTE: z.url().optional(),
  /** Só para testes: endereço aceite além dos do TOConline. */
  TOCONLINE_URL_TESTE: z.url().optional(),
});

export type Env = z.infer<typeof esquema>;
let cache: Env | null = null;

export function env(): Env {
  if (cache) return cache;
  const vazio = (v: string | undefined) => (v === "" ? undefined : v);
  const bruto = Object.fromEntries(Object.keys(esquema.shape).map((k) => [k, vazio(process.env[k])]));
  const r = esquema.safeParse(bruto);
  if (!r.success) {
    const campos = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuração inválida (variáveis de ambiente): ${campos}`);
  }
  if (r.data.NODE_ENV === "production" && !r.data.APP_URL.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(r.data.APP_URL)) {
    throw new Error("Configuração inválida: em produção APP_URL tem de usar https://");
  }
  cache = r.data;
  return cache;
}

export const smtpConfigurado = () => {
  const e = env();
  return !!(e.SMTP_HOST && e.SMTP_FROM);
};

/** Cookies "Secure" sempre que a app é servida por HTTPS. */
export const usaHttps = () => env().APP_URL.startsWith("https://");
