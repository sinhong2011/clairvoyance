// Reads the probes together and says what they mean. Pure, so it can be
// tested without a browser.

import type { Connection } from "@clairvoyance/core";
import type { BrowserInfo, ProbeState } from "./probe";

export type Finding = { tone: "ok" | "warn" | "info" | "dim"; text: string };

/** Minutes east of UTC for a time zone, at `at`. Null when the zone is unknown. */
export function utcOffset(timeZone: string, at = new Date()): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at);
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    const m = /GMT(?:([+-])(\d{1,2})(?::?(\d{2}))?)?/.exec(name);
    if (!m) return null;
    if (!m[1]) return 0;
    const mins = Number(m[2]) * 60 + Number(m[3] ?? 0);
    return m[1] === "-" ? -mins : mins;
  } catch {
    return null;
  }
}

/** Loopback, private (RFC 1918), CGNAT, link-local and unique-local addresses. */
export function isLocalAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v === "::1" || v.startsWith("fe80:") || /^f[cd][0-9a-f]{2}:/.test(v)) return true;
  const m = /^(\d+)\.(\d+)\./.exec(v.replace(/^::ffff:/, ""));
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

export const formatOffset = (mins: number) => {
  const sign = mins < 0 ? "-" : "+";
  const a = Math.abs(mins);
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`;
};

export function analyze(input: {
  connection: Connection | null;
  v4: ProbeState;
  v6: ProbeState;
  browser: BrowserInfo | null;
  at?: Date;
}): Finding[] {
  const { connection: c, v4, v6, browser } = input;
  const out: Finding[] = [];

  // Time zone: compare offsets, not names (Asia/Taipei and Asia/Shanghai agree).
  const ipZone = c?.location.timezone;
  const browserZone = browser?.timezone;
  if (ipZone && browserZone) {
    const a = utcOffset(browserZone, input.at);
    const b = utcOffset(ipZone, input.at);
    if (a !== null && b !== null && a !== b) {
      out.push({
        tone: "warn",
        text: `browser clock says ${browserZone} (${formatOffset(a)}), your IP is placed in ${ipZone} (${formatOffset(b)}): a VPN or proxy, or a travelling laptop`,
      });
    } else if (a !== null && b !== null) {
      out.push({ tone: "ok", text: `browser time zone agrees with your IP's location (${formatOffset(a)})` });
    }
  }

  const v4ok = v4.status === "ok" ? v4.trace : null;
  const v6ok = v6.status === "ok" ? v6.trace : null;

  if (v4ok && v6ok) {
    out.push({ tone: "ok", text: "dual-stack: IPv4 and IPv6 both reach the internet" });
    if (v4ok.loc && v6ok.loc && v4ok.loc !== v6ok.loc) {
      out.push({
        tone: "warn",
        text: `IPv4 leaves from ${v4ok.loc} but IPv6 from ${v6ok.loc}: one family may be bypassing your VPN`,
      });
    }
  } else if (v4ok && v6.status === "fail") {
    out.push({ tone: "dim", text: "no IPv6 route: sites only ever see your IPv4 address" });
  } else if (v6ok && v4.status === "fail") {
    out.push({ tone: "info", text: "IPv6 only: no IPv4 route from this network" });
  }

  // A private or loopback address means a local dev server or a proxy in front
  // of the Worker, not a route difference worth reporting.
  if (c?.ip && !isLocalAddress(c.ip) && (v4ok || v6ok)) {
    const seen = [v4ok?.ip, v6ok?.ip].filter(Boolean);
    if (!seen.includes(c.ip)) {
      out.push({
        tone: "warn",
        text: `this page was loaded from ${c.ip}, the probes left from ${seen.join(" and ")}: traffic to different hosts takes different routes (proxy rules?)`,
      });
    }
  }

  if (v4ok?.warp === "on" || v6ok?.warp === "on") {
    out.push({ tone: "info", text: "Cloudflare WARP is on for this connection" });
  }
  if (browser?.webdriver) out.push({ tone: "warn", text: "navigator.webdriver is set: this browser is being automated" });
  if (browser?.gpc) out.push({ tone: "ok", text: "Global Privacy Control is on" });

  return out;
}
