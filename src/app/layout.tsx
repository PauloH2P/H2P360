import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "H2P360",
  description: "Gestão de ferramentas, requisições e frota · H2Plus Energy",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#9caf88" /* = --brand em tokens.css */ };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Tudo é gerado por pedido: necessário para o nonce da Content-Security-Policy.
  await connection();
  return (
    <html lang="pt-PT" className="h-full antialiased">
      <body className="min-h-full bg-surface-100 text-ink">{children}</body>
    </html>
  );
}
