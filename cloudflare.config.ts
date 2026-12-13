import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "cam-boxing",
    entrypoint,
    compatibilityDate: "2026-12-12",
    domains: ["boxing.enludus.com"],
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api", "/api/*"],
    },
    env: {
      ROOM_LIMIT: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 20, period: 60 },
      }),
    },
    exports: {
      BoxingRoom: exports.durableObject({ storage: "sqlite" }),
    },
    // WebSocket credentials are currently passed in the URL query.
    // Keep request logging disabled until authentication is migrated.
    observability: { enabled: false, redactQueryString: true },
  },
});
