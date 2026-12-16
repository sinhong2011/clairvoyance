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
          id: "/",
          name: "clairvoyance",
          short_name: "clairvoyance",
          description: "See your connection the way the network does: IP, location, network, speed and leaks, in a terminal.",
          lang: "en",
          dir: "ltr",
          // ?source=pwa only tells the page it was opened as an app; it drops it from the address.
          start_url: "/?source=pwa",
          display: "standalone",
          orientation: "any",
          theme_color: "#0b0d0c",
          background_color: "#0b0d0c",
          categories: ["utilities", "developer tools", "productivity"],
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
            { src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          ],
          // Long-press on the icon (Android, desktop). The page runs these only when opened as an app.
          shortcuts: [
            { name: "Speed test", short_name: "speed", description: "Download, upload and latency to Cloudflare", url: "/?run=speed", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
            { name: "Can I reach…", short_name: "reach", description: "Google, YouTube, ChatGPT and other big sites from here", url: "/?run=reach", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
            { name: "Privacy tests", short_name: "privacy", description: "WebRTC leak, DNS leak and fingerprint", url: "/?run=privacy", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          ],
          // The richer install dialog in Chrome.
          screenshots: [
            { src: "/screenshots/wide.webp", sizes: "2560x1600", type: "image/webp", form_factor: "wide", label: "The terminal and the inspector" },
            { src: "/screenshots/narrow.webp", sizes: "1170x2532", type: "image/webp", form_factor: "narrow", label: "Which big sites this phone can reach" },
          ],
        },
        appleTouchIcon: "/apple-touch-icon.png",
        // The home page shows the visitor's own connection, so it is never answered from a
        // cache: offline gets a page that says so instead of an old IP.
        offlineFallback: "/offline.html",
        networkTimeoutSeconds: 0,
        // Fonts (over a hundred files), launch screens and screenshots load when used, not on install.
        excludePrecache: [/\.woff2?$/, "/splash/", "/screenshots/", "/og.png"],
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
