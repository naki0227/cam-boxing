import { defineConfig } from "vitest/config";

export default defineConfig({
  server: { proxy: { "/api": { target: "http://localhost:8787", ws: true } } },
  test: { environment: "node" },
});
