import "server-only";
import nodemailer from "nodemailer";
import { env, smtpConfigurado } from "@/lib/env";

/** Envia um email por SMTP (ex.: Microsoft 365). Devolve false se o SMTP não estiver configurado ou falhar. */
export async function enviarEmail(para: string, assunto: string, texto: string): Promise<boolean> {
  if (!smtpConfigurado()) return false;
  const e = env();
  try {
    const t = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT ?? 587,
      secure: (e.SMTP_PORT ?? 587) === 465,
      requireTLS: (e.SMTP_PORT ?? 587) !== 465,
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
    });
    await t.sendMail({ from: e.SMTP_FROM, to: para, subject: assunto, text: texto });
    return true;
  } catch (erro) {
    console.error("[email] falhou o envio:", (erro as Error).message);
    return false;
  }
}
