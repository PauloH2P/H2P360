import type { NextConfig } from "next";

// App interna e totalmente dinâmica (sessão por cookies em todas as páginas),
// por isso não usamos Cache Components.
const nextConfig: NextConfig = {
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
