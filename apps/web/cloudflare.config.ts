import { bindings, defineConfig } from "cf/config";

// The web Worker: AshlarJS server rendering, plus a thin /api/* proxy to the
// API Worker over a service binding (no public hop, no CORS).
export default defineConfig({
  worker: {
    name: "clairvoyance-web",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    // For now the app lives on a subdomain of the AshlarUI site.
    domains: ["clairvoyance.ashlarui.com"],
    // Solid's server runtime needs AsyncLocalStorage.
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "virtual:solid-ssr-handler",
    // Prerendered pages and client files are static assets; the rest runs the Solid handler.
    assets: { htmlHandling: "drop-trailing-slash", notFoundHandling: "none" },
    env: {
      API: bindings.worker({ worker: "clairvoyance-api" }),
    },
  },
});
