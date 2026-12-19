import type { NextConfig } from "next";

// Cabeçalhos de segurança para todas as respostas (a Content-Security-Policy com nonce é posta em src/proxy.ts).
const cabecalhos = [
  // HTTPS obrigatório durante 2 anos, também nos subdomínios
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Não deixa o browser "adivinhar" tipos de ficheiro
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Não pode ser metida dentro de iframes de outros sites (clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Desliga funcionalidades do browser que a app não usa
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

// App interna e totalmente dinâmica (sessão por cookies em todas as páginas),
// por isso não usamos Cache Components.
const nextConfig: NextConfig = {
  poweredByHeader: false, // não anunciar "X-Powered-By: Next.js"
  productionBrowserSourceMaps: false, // não publicar o código-fonte no browser
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb", // uploads até 5 MB (ver src/lib/seguranca/upload.ts)
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: cabecalhos }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
