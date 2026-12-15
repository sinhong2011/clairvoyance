// AshlarUI components are used from source (not on npm yet). They live in
// .ashlar-ui (gitignored): a shallow clone of the public ashlarjs/ashlar-ui
// repository at ASHLAR_UI_COMMIT, fetched on postinstall and whenever Vite
// loads the config with a new pin. It sits inside this app so the components'
// own imports (@kobalte/core, motion, …) resolve from this app's node_modules.
//
// To work against a local checkout instead, make the folder a symlink:
//   rm -rf .ashlar-ui && ln -s /path/to/ashlar-ui .ashlar-ui

import path from "node:path";
import { pinnedCheckout } from "./scripts/pinned-checkout.ts";

/** Bump to take newer components; `git ls-remote <repo> main` gives the latest. */
export const ASHLAR_UI_COMMIT = "48da44a85fe1aa4cf0fc413938d6ed15145e1c84";

/** The AshlarUI `packages/` folder. */
export function ashlarUiPackages(): string {
  const dir = pinnedCheckout({
    dir: path.join(import.meta.dirname, ".ashlar-ui"),
    repo: "https://github.com/ashlarjs/ashlar-ui.git",
    commit: ASHLAR_UI_COMMIT,
    label: "web",
  });
  return path.join(dir, "packages");
}

if (import.meta.main) ashlarUiPackages();
