import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_LOCAL, COOKIE_SEGURO } from "@/lib/seguranca/cookie";
import { registarEventoBruto } from "@/lib/seguranca/registo";
import { ipDe } from "@/lib/seguranca/ip";

/**
 * Corre antes de cada pedido:
 *  - obriga a HTTPS em produção;
 *  - bloqueia pedidos de escrita vindos de outros sites (CSRF) e aplica CORS restrito em /api;
 *  - gera a Content-Security-Policy com nonce (proteção contra XSS);
 *  - manda para /login quem não tem cookie de sessão (a sessão é validada a sério no servidor, em getSessao()).
 */
const PUBLICAS = ["/logo-h2p.svg", "/login", "/recuperar", "/definir-password", "/primeiro-acesso", "/api/saude"];
const SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

const producao = () => process.env.NODE_ENV === "production";
const appUrl = () => process.env.APP_URL ?? "";

function origensPermitidas(req: NextRequest) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const lista = new Set<string>();
  if (host) lista.add(`${proto}://${host}`);
  try {
    if (appUrl()) lista.add(new URL(appUrl()).origin);
  } catch {}
  return lista;
}

function origensCors() {
  return new Set((process.env.CORS_ORIGENS ?? "").split(",").map((o) => o.trim()).filter(Boolean));
}

function info(req: NextRequest) {
  return { ip: ipDe(req.headers), userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300) };
}

function csp(nonce: string) {
  const dev = !producao();
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Tailwind gera CSS em ficheiro; React usa atributos style inline em alguns componentes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(appUrl().startsWith("https://") ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const metodo = request.method.toUpperCase();

  // 1) HTTPS obrigatório (o Vercel já redireciona; isto cobre um servidor próprio atrás de um proxy).
  if (producao() && request.headers.get("x-forwarded-proto") === "http" && appUrl().startsWith("https://")) {
    const url = request.nextUrl.clone();
    url.protocol = "https:";
    return NextResponse.redirect(url, 308);
  }

  const origem = request.headers.get("origin");
  const api = pathname.startsWith("/api/");

  // 2) CORS restrito: só a própria app e as origens em CORS_ORIGENS.
  if (api && origem && !origensPermitidas(request).has(origem) && !origensCors().has(origem)) {
    await registarEventoBruto("origem_bloqueada", "aviso", { ...info(request), detalhe: { origem: origem.slice(0, 200), caminho: pathname } });
    return new NextResponse(null, { status: 403 });
  }
  if (api && metodo === "OPTIONS") {
    const r = new NextResponse(null, { status: 204 });
    if (origem) {
      r.headers.set("Access-Control-Allow-Origin", origem);
      r.headers.set("Access-Control-Allow-Methods", "GET, POST");
      r.headers.set("Access-Control-Allow-Headers", "Content-Type");
      r.headers.set("Access-Control-Max-Age", "600");
      r.headers.set("Vary", "Origin");
    }
    return r;
  }

  // 3) CSRF: um pedido de escrita tem de vir da própria app (Origin igual). Sem Origin, recusa.
  if (!SEGUROS.has(metodo)) {
    const fetchSite = request.headers.get("sec-fetch-site");
    const valida = origem ? origensPermitidas(request).has(origem) : false;
    if (!valida || (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")) {
      await registarEventoBruto("csrf_bloqueado", "critico", {
        ...info(request), detalhe: { origem: origem?.slice(0, 200) ?? null, sec_fetch_site: fetchSite, caminho: pathname },
      });
      return new NextResponse("Pedido recusado.", { status: 403 });
    }
  }

  // 4) Sem cookie de sessão → login (a validação completa é feita no servidor).
  const publica = PUBLICAS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const temCookie = !!(request.cookies.get(COOKIE_SEGURO)?.value || request.cookies.get(COOKIE_LOCAL)?.value);
  if (!publica && !temCookie) {
    if (api) return NextResponse.json({ erro: "Sem sessão" }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // 5) CSP com nonce por pedido
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const politica = csp(nonce);
  const cabecalhos = new Headers(request.headers);
  cabecalhos.set("x-nonce", nonce);
  cabecalhos.set("Content-Security-Policy", politica);
  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set("Content-Security-Policy", politica);
  if (api && origem) {
    resposta.headers.set("Access-Control-Allow-Origin", origem);
    resposta.headers.set("Vary", "Origin");
  }
  // Páginas com dados pessoais: não guardar em caches partilhadas
  if (!api) resposta.headers.set("Cache-Control", "private, no-store");
  return resposta;
}

export const config = {
  // Todos os pedidos exceto ficheiros estáticos do build (incluindo prefetch, para o CSRF não ter exceções).
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
