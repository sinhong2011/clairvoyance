// A shallow clone of a public repository at a pinned commit, for source the
// workspace uses but npm does not have yet (AshlarUI, Quartzdocs). The folder is
// gitignored; it is cloned when missing or when the pin changes. A symlink in its
// place points at a local checkout instead and is left alone.

import { spawnSync } from "node:child_process";
import fs from "node:fs";

const STAMP = ".pinned-commit";

export function pinnedCheckout(o: { dir: string; repo: string; commit: string; label: string }) {
  const linked = fs.existsSync(o.dir) && fs.lstatSync(o.dir).isSymbolicLink();
  if (linked) return o.dir;
  const stamp = `${o.dir}/${STAMP}`;
  const current = fs.existsSync(stamp) ? fs.readFileSync(stamp, "utf8").trim() : null;
  if (current === o.commit) return o.dir;

  console.log(`[${o.label}] fetching ${o.repo.replace(/^https:\/\/github.com\//, "").replace(/\.git$/, "")} ${o.commit.slice(0, 7)}`);
  fs.rmSync(o.dir, { recursive: true, force: true });
  fs.mkdirSync(o.dir, { recursive: true });
  const git = (args: string[]) => {
    const r = spawnSync("git", args, { cwd: o.dir, stdio: ["ignore", "ignore", "inherit"] });
    if (r.status !== 0) throw new Error(`[${o.label}] git ${args.join(" ")} failed`);
  };
  git(["init", "-q"]);
  git(["fetch", "-q", "--depth", "1", o.repo, o.commit]);
  git(["checkout", "-q", "FETCH_HEAD"]);
  fs.writeFileSync(stamp, o.commit + "\n");
  return o.dir;
}
