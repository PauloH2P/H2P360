/**
 * IP real do cliente. Só se confia em cabeçalhos postos pela infraestrutura:
 *  - no Vercel: x-vercel-forwarded-for / x-real-ip (o Vercel substitui o que o cliente mandar);
 *  - num servidor próprio: x-real-ip, que o nginx/proxy TEM de definir com $remote_addr (substituindo o do cliente).
 */
export function ipDe(h: { get(nome: string): string | null }): string {
  const ip = process.env.VERCEL
    ? h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim()
    : h.get("x-real-ip")?.trim();
  return (ip || "desconhecido").slice(0, 64);
}
