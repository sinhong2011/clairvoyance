import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// The API Worker. It has no public hostname: the web Worker reaches it only
// through a service binding, so every request passes the web Worker's /api/*
// proxy (and `curl` users hit the web Worker's /ip and /api/* instead).
export default defineConfig({
  worker: {
    name: "clairvoyance-api",
    compatibilityDate: "2026-12-01",
    workersDev: false,
    previewUrls: false,
    entrypoint,
    env: {
      // Sent as the User-Agent on upstream requests, so operators can reach us.
      UPSTREAM_UA: bindings.text("clairvoyance/0.0"),
      // Shared reports; each key expires on its own.
      REPORTS: bindings.kv(),
      // Per-visitor limits for the endpoints that cost an upstream request or storage.
      LIMITS: bindings.rateLimit({ namespace: "1001", simple: { limit: 20, period: 60 } }),
    },
    triggers: [
      // Phase 2: refresh offline datasets (CAIDA, PeeringDB, OUI, MaxMind ASN) into D1/R2.
      triggers.scheduled({ schedule: "17 4 * * *" }),
    ],
  },
});
