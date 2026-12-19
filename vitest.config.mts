import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "testes/unit/vazio.ts"),
    },
  },
  test: { include: ["testes/unit/**/*.test.ts"], testTimeout: 20000 },
});
