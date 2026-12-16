// The pure side of `wifi`: what a browser can honestly say about a Wi-Fi link.
// It cannot read the SSID, the signal or the channel, so this scores what it
// can measure (latency, jitter, loss to Cloudflare's edge) and adds the
// connection hints Chrome and Android expose. Nothing here touches the network.

import type { Finding } from "./findings";
import { pingStats } from "./format";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["wifi"]["verdicts"];

// ---------- quality ----------

export type Quality = {
  sent: number;
  received: number;
  /** Percent of probes that got no answer. */
  loss: number;
  median: number | null;
  p95: number | null;
  min: number | null;
  max: number | null;
  jitter: number | null;
};

function pct(sorted: number[], p: number): number {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/** Round trips in ms (null = lost) → the numbers that decide whether a link feels good. */
export function summarizeQuality(samples: ReadonlyArray<number | null>): Quality {
  const stats = pingStats(samples);
  if (!stats) return { sent: samples.length, received: 0, loss: samples.length ? 100 : 0, median: null, p95: null, min: null, max: null, jitter: null };
  const sorted = samples.filter((v): v is number => v !== null).sort((a, b) => a - b);
  return {
    sent: stats.sent,
    received: stats.received,
    loss: stats.loss,
    median: pct(sorted, 0.5),
    p95: pct(sorted, 0.95),
    min: stats.min,
    max: stats.max,
    jitter: stats.jitter,
  };
}

export type Grade = "A" | "B" | "C" | "D" | "F";
const ORDER: Grade[] = ["A", "B", "C", "D", "F"];

const gradeBy = (value: number, limits: [number, number, number, number]): Grade => {
  const i = limits.findIndex((l) => value < l);
  return ORDER[i === -1 ? 4 : i]!;
};

/** The worst of latency, jitter and loss: one bad number is what you feel. */
export function gradeQuality(q: Quality): Grade | null {
  if (q.median === null) return null;
  const parts = [gradeBy(q.median, [40, 80, 150, 300]), gradeBy(q.jitter ?? 0, [8, 20, 40, 80]), gradeBy(q.loss, [0.5, 1.5, 4, 10])];
  return parts.reduce((worst, g) => (ORDER.indexOf(g) > ORDER.indexOf(worst) ? g : worst));
}

/** What the grade is good for, in the language of `v`. */
export function assessQuality(q: Quality, v: Verdicts = en.wifi.verdicts): Finding[] {
  if (q.median === null) return [{ tone: "warn", text: v.unreachable }];
  const out: Finding[] = [];
  const grade = gradeQuality(q)!;
  out.push(grade === "A" || grade === "B" ? { tone: "ok", text: v.good } : grade === "C" ? { tone: "info", text: v.fair } : { tone: "warn", text: v.poor });
  if (q.loss >= 1.5) out.push({ tone: "warn", text: v.lossy(q.loss.toFixed(q.loss < 10 ? 1 : 0)) });
  if ((q.jitter ?? 0) >= 20) out.push({ tone: "warn", text: v.jittery(Math.round(q.jitter!)) });
  if (q.median >= 150) out.push({ tone: "warn", text: v.slow(Math.round(q.median)) });
  if (q.p95 !== null && q.median < 150 && q.p95 > q.median * 3 && q.p95 - q.median > 60) out.push({ tone: "info", text: v.spikes(Math.round(q.p95)) });
  return out;
}

// ---------- the hints a browser gives ----------

export type LinkHints = {
  /** "wifi", "cellular", "ethernet" … only where the browser says (Android Chrome). */
  type: string | null;
  /** "4g", "3g" … the browser's own rough class. */
  effective: string | null;
  /** Mbit/s, rounded by the browser to 25 kbit/s steps. */
  downlink: number | null;
  rtt: number | null;
  saveData: boolean;
  online: boolean;
};

type NetworkInformation = { type?: string; effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };

export function readLinkHints(nav: { connection?: NetworkInformation; onLine?: boolean } = navigator as never): LinkHints {
  const c = nav.connection;
  return {
    type: c?.type ?? null,
    effective: c?.effectiveType ?? null,
    downlink: typeof c?.downlink === "number" ? c.downlink : null,
    rtt: typeof c?.rtt === "number" ? c.rtt : null,
    saveData: c?.saveData === true,
    online: nav.onLine !== false,
  };
}

// ---------- the QR code ----------

export type Security = "WPA" | "WEP" | "nopass";

/** `\ ; , : "` are special inside the WIFI: payload. */
const escapeField = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");

/** The string phone cameras read as "join this network". */
export function wifiPayload(ssid: string, password: string, security: Security, hidden: boolean): string {
  const parts = [`T:${security}`, `S:${escapeField(ssid)}`];
  if (security !== "nopass") parts.push(`P:${escapeField(password)}`);
  if (hidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}

export type QrArgs = { ssid: string; password: string; security: Security; hidden: boolean };

/** `qr <ssid> [password] [--open|--wep] [--hidden]`; null when there is no name. */
export function parseQrArgs(args: readonly string[]): QrArgs | null {
  let security: Security | null = null;
  let hidden = false;
  const words: string[] = [];
  for (const a of args) {
    const f = a.toLowerCase();
    if (f === "--open" || f === "--nopass") security = "nopass";
    else if (f === "--wep") security = "WEP";
    else if (f === "--wpa") security = "WPA";
    else if (f === "--hidden") hidden = true;
    else words.push(a);
  }
  const [ssid, password = ""] = words;
  if (!ssid || words.length > 2) return null;
  // No password means an open network, unless the user said otherwise.
  return { ssid, password, security: security ?? (password ? "WPA" : "nopass"), hidden };
}

// ---------- passwords ----------

/** No 0/O, 1/l/I: a password is read off a sticker as often as it is typed. */
export const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const PASS_MIN = 8;
export const PASS_MAX = 63; // the WPA limit
export const PASS_DEFAULT = 16;

/** `length` characters, each chosen uniformly (rejection sampling: no modulo bias). */
export function generatePassword(length: number, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    for (const b of random(length * 2)) {
      if (b < limit && out.length < length) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

export const entropyBits = (length: number) => length * Math.log2(ALPHABET.length);

export type Strength = "weak" | "fair" | "strong" | "excellent";
export const strengthOf = (bits: number): Strength => (bits < 45 ? "weak" : bits < 65 ? "fair" : bits < 85 ? "strong" : "excellent");

/** 16 → 16, "x" → null, 200 → clamped to the WPA range. */
export function parsePassLength(arg: string | undefined): number | null {
  if (arg === undefined) return PASS_DEFAULT;
  if (!/^\d{1,3}$/.test(arg)) return null;
  return Math.min(PASS_MAX, Math.max(PASS_MIN, Number(arg)));
}

// ---------- reachability ----------

export type CaptiveVerdict = "online" | "partial" | "offline";

/** Two HTTPS endpoints that must answer with Cloudflare's trace: a portal cannot fake that. */
export function classifyReach(results: ReadonlyArray<boolean>): CaptiveVerdict {
  const ok = results.filter(Boolean).length;
  return ok === results.length ? "online" : ok === 0 ? "offline" : "partial";
}

/** Cloudflare's /cdn-cgi/trace is key=value lines starting with `fl=`; a login page is HTML. */
export const isTrace = (body: string) => /^fl=/m.test(body) && /^ip=/m.test(body);

// ---------- monitor ----------

export const MONITOR_DEFAULT = 1;
export const MONITOR_MAX = 10;

/** Minutes for `wifi monitor [n]`: 1 by default, up to 10; null when it is not a number. */
export function parseMinutes(arg: string | undefined): number | null {
  if (arg === undefined) return MONITOR_DEFAULT;
  const n = Number(arg);
  return Number.isFinite(n) && n > 0 ? Math.min(MONITOR_MAX, n) : null;
}
