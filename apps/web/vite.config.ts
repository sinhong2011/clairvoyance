import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { ashlar } from "ashlarjs/vite";
import { defineConfig } from "vite-plus";
import { ashlarUiPackages } from "./ashlar-ui.ts";

const ashlarPackages = ashlarUiPackages();

export default defineConfig({
  plugins: [
    ashlar({
      deploy: "cloudflare",
      pwa: {
        manifest: {
          name: "clairvoyance",
          short_name: "clairvoyance",
          description: "See your connection the way the network does.",
          theme_color: "#0b0d0c",
          background_color: "#0b0d0c",
          icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
        },
        offlineFallback: "/",
      },
    }),
    tailwindcss(),
  ],
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    alias: {
      "@ashlar-ui/tokens": path.join(ashlarPackages, "tokens"),
      "@ashlar-ui/core": path.join(ashlarPackages, "core/src"),
      "@ashlar-ui/ui": path.join(ashlarPackages, "ui/src"),
    },
  },
  server: {
    port: 5173,
    fs: { allow: [path.resolve(import.meta.dirname, "../.."), ashlarPackages] },
  },
  build: { target: "esnext" },
  fmt: { ignorePatterns: ["file-routes.d.ts", "dist/**", ".ashlar-ui/**"] },
  lint: { ignorePatterns: ["file-routes.d.ts", "dist/**", ".ashlar-ui/**"] },
});
