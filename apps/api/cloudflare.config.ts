import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// The API Worker. The web Worker reaches it through a service binding (no
// public hop); it also answers on its own hostname for `curl`.
export default defineConfig({
  worker: {
    name: "clairvoyance-api",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    entrypoint,
    env: {
      // Sent as the User-Agent on upstream requests, so operators can reach us.
      UPSTREAM_UA: bindings.text("clairvoyance/0.0"),
    },
    triggers: [
      // Phase 2: refresh offline datasets (CAIDA, PeeringDB, OUI, MaxMind ASN) into D1/R2.
      triggers.scheduled({ schedule: "17 4 * * *" }),
    ],
  },
});
