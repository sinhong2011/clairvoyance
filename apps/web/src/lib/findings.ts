// Reads the probes together and says what they mean. Pure, so it can be
// tested without a browser.

import { hasProxyEvidence, type Connection } from "@clairvoyance/core";
import { en, type Messages } from "./i18n/en";
import type { BrowserInfo, ProbeState } from "./probe";
import { isRelayEgress, sameExit } from "./relay";

type FindingText = Messages["findings"];

/** `kind` groups transport findings, so the tls and headers commands can pick theirs. */
/** The mark a finding is printed with. */
export const mark = (tone: string) => (tone === "ok" ? "✓" : tone === "warn" ? "!" : "·");

export type Finding = { tone: "ok" | "warn" | "info" | "dim"; text: string; kind?: "tls" | "proxy" | "http" };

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

/**
 * The browser and major version a User-Agent claims, for the browsers whose
 * default TLS behaviour we can reason about. Null for anything else.
 */
export function claimedBrowser(ua: string | null | undefined): { name: "chrome" | "firefox"; major: number } | null {
  if (!ua || /mobile|android|iphone|ipad/i.test(ua)) return null;
  const firefox = /Firefox\/(\d+)/.exec(ua);
  if (firefox) return { name: "firefox", major: Number(firefox[1]) };
  // Edge, Brave, Arc, Opera: all Chromium, all say Chrome/N.
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome) return { name: "chrome", major: Number(chrome[1]) };
  return null;
}

/** Desktop releases that offer X25519MLKEM768 by default. */
const PQ_SINCE = { chrome: 131, firefox: 132 } as const;

/** What the TLS handshake and the request headers say about the path to the edge. */
export function analyzeTransport(c: Connection | null, m: FindingText = en.findings): Finding[] {
  if (!c) return [];
  const out: Finding[] = [];
  const tls = c.tls;
  if (tls?.postQuantum === true) {
    out.push({ tone: "ok", kind: "tls", text: m.pq(tls.keyExchange ?? "") });
  } else if (tls?.postQuantum === false) {
    const claimed = claimedBrowser(c.client.userAgent);
    if (claimed && claimed.major >= PQ_SINCE[claimed.name]) {
      out.push({ tone: "warn", kind: "tls", text: m.pqDowngrade(tls.keyExchange ?? "") });
    } else {
      out.push({ tone: "dim", kind: "tls", text: m.classical(tls.keyExchange ?? "") });
    }
  }
  if (c.proxy && hasProxyEvidence(c.proxy)) {
    const parts = [
      c.proxy.forwardedFor.length ? `X-Forwarded-For ${c.proxy.forwardedFor.join(", ")}` : null,
      c.proxy.via ? `Via ${c.proxy.via}` : null,
      c.proxy.forwarded ? `Forwarded ${c.proxy.forwarded}` : null,
      ...c.proxy.other.map(([k]) => k),
    ].filter(Boolean);
    out.push({ tone: "warn", kind: "proxy", text: m.proxyHeaders(parts.join(" · ")) });
  }
  if (c.edge.httpProtocol === "HTTP/1.1" && claimedBrowser(c.client.userAgent)) {
    out.push({ tone: "info", kind: "http", text: m.http11 });
  }
  return out;
}

export function analyze(
  input: {
    connection: Connection | null;
    v4: ProbeState;
    v6: ProbeState;
    browser: BrowserInfo | null;
    at?: Date;
  },
  m: FindingText = en.findings,
): Finding[] {
  const { connection: c, v4, v6, browser } = input;
  const out: Finding[] = [];

  // Time zone: compare offsets, not names (Asia/Taipei and Asia/Shanghai agree).
  const ipZone = c?.location.timezone;
  const browserZone = browser?.timezone;
  if (ipZone && browserZone) {
    const a = utcOffset(browserZone, input.at);
    const b = utcOffset(ipZone, input.at);
    if (a !== null && b !== null && a !== b) {
      out.push({ tone: "warn", text: m.tzMismatch(browserZone, formatOffset(a), ipZone, formatOffset(b)) });
    } else if (a !== null && b !== null) {
      out.push({ tone: "ok", text: m.tzMatch(formatOffset(a)) });
    }
  }

  const v4ok = v4.status === "ok" ? v4.trace : null;
  const v6ok = v6.status === "ok" ? v6.trace : null;

  if (v4ok && v6ok) {
    out.push({ tone: "ok", text: m.dualStack });
    // Both through the relay: it places each family on its own, nothing goes around it.
    const bothRelayed = isRelayEgress(v4ok.ip) && isRelayEgress(v6ok.ip);
    if (v4ok.loc && v6ok.loc && v4ok.loc !== v6ok.loc && !bothRelayed) {
      out.push({ tone: "warn", text: m.familySplit(v4ok.loc, v6ok.loc) });
    }
  } else if (v4ok && v6.status === "fail") {
    out.push({ tone: "dim", text: m.noIpv6 });
  } else if (v6ok && v4.status === "fail") {
    out.push({ tone: "info", text: m.ipv6Only });
  }

  // A private or loopback address means a local dev server or a proxy in front
  // of the Worker, not a route difference worth reporting.
  if (c?.ip && !isLocalAddress(c.ip) && (v4ok || v6ok)) {
    const seen = [v4ok?.ip, v6ok?.ip].filter(Boolean);
    if (!seen.includes(c.ip) && !seen.some((ip) => sameExit(c.ip!, ip!))) {
      out.push({ tone: "warn", text: m.routeSplit(c.ip, seen.join(m.and)) });
    }
  }

  if (v4ok?.warp === "on" || v6ok?.warp === "on") {
    out.push({ tone: "info", text: m.warp });
  } else if ([c?.ip, v4ok?.ip, v6ok?.ip].some(isRelayEgress)) {
    out.push({ tone: "info", text: m.privateRelay });
  }
  if (browser?.webdriver) out.push({ tone: "warn", text: m.webdriver });
  if (browser?.gpc) out.push({ tone: "ok", text: m.gpc });

  out.push(...analyzeTransport(c, m));
  return out;
}
