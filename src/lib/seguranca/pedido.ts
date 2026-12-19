import "server-only";
import { headers } from "next/headers";
import { ipDe } from "./ip";

/** IP e browser de quem fez o pedido (para limites e registo de segurança). */
export async function infoPedido() {
  const h = await headers();
  return { ip: ipDe(h), userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}
