// The install command: the browser's own prompt where there is one, otherwise
// where the button is on this device. Apart from install.ts, which tests load:
// ashlarjs/pwa needs the build's virtual config.

import { usePwa } from "ashlarjs/pwa";
import { isStandalone, platformOf } from "./install";
import type { IO } from "./terminal";

export async function runInstall(io: IO) {
  const pwa = usePwa();
  const installed = isStandalone();
  io.kv([
    [(m) => m.install.app, (m) => (installed ? m.install.standalone : m.install.inTab), installed ? "ok" : undefined],
    [(m) => m.install.offline, (m) => (pwa.offlineReady() ? m.install.offlineReady : m.install.offlineNot), pwa.offlineReady() ? "ok" : "dim"],
  ]);
  if (installed) return io.print((m) => m.install.already, "ok");

  if (pwa.canInstall()) {
    const task = io.task((m) => m.install.asking);
    const outcome = await pwa.promptInstall();
    if (outcome === "accepted") task.done((m) => m.install.accepted, "ok");
    else task.fail((m) => m.install.dismissed);
    return;
  }
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  io.print((m) => (platform === "ios" ? m.install.ios : platform === "mac-safari" ? m.install.macSafari : m.install.other), "info");
}
