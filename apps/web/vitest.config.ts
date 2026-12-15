import { defineConfig } from "vite-plus";

// Unit tests cover the pure logic in src/lib; they need neither the AshlarJS
// nor the Cloudflare plugin, so this config leaves vite.config.ts alone.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
