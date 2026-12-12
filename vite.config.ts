import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  plugins: mode === "go" || mode === "test" ? [] : [cloudflare()],
  server:
    mode === "go"
      ? { proxy: { "/api": { target: "http://localhost:8787", ws: true } } }
      : undefined,
  test: { environment: "node" },
}));
