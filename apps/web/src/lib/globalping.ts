// Global ping and traceroute through Globalping (https://globalping.io), a
// free network of probes run by volunteers and jsDelivr. Its API allows CORS,
// so the browser calls it directly and each visitor spends their own hourly
// allowance (250 probe runs per IP without a token). A measurement is created
// with POST, then polled until every probe has finished.

import { parseCheckTarget } from "@clairvoyance/core";
import type { Finding } from "./findings";
import { en, type Messages } from "./i18n/en";

const API = "https://api.globalping.io/v1/measurements";

export type Location = { magic: string; limit: number };

/** Nine probes spread over the continents, for `gping` with no `from`. */
export const WORLD: Location[] = [
  { magic: "Asia", limit: 2 },
  { magic: "Europe", limit: 2 },
  { magic: "North America", limit: 2 },
  { magic: "South America", limit: 1 },
  { magic: "Oceania", limit: 1 },
  { magic: "Africa", limit: 1 },
];

export type Probe = {
  continent: string;
  country: string;
  city: string;
  asn: number;
  network: string;
};

export type Stats = { min: number | null; avg: number | null; max: number | null; loss: number | null };

export type PingResult = {
  status: "in-progress" | "finished" | "failed" | "offline";
  resolvedAddress?: string | null;
  stats?: Stats;
  timings?: Array<{ rtt: number }>;
  rawOutput?: string;
};

export type Hop = {
  asn: number[];
  resolvedAddress: string | null;
  resolvedHostname: string | null;
  stats: Stats;
};

export type MtrResult = {
  status: "in-progress" | "finished" | "failed" | "offline";
  resolvedAddress?: string | null;
  hops?: Hop[];
  rawOutput?: string;
};

export type Measurement<R> = {
  id: string;
  status: "in-progress" | "finished";
  results: Array<{ probe: Probe; result: R }>;
};

// ---------- arguments ----------

export type Parsed = { target: string | null; from: string[] };

/**
 * `gping`, `gping 1.1.1.1`, `gping example.com from Tokyo, DE`,
 * `trace from AS13335`. A URL is cut down to its host.
 */
export function parseArgs(args: string[]): Parsed | { error: "target" | "private"; input: string } {
  const i = args.findIndex((a) => a.toLowerCase() === "from");
  const before = i === -1 ? args : args.slice(0, i);
  const after = i === -1 ? [] : args.slice(i + 1);
  const from = after
    .join(" ")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const raw = before.join(" ").trim();
  if (!raw) return { target: null, from };
  const parsed = parseCheckTarget(raw);
  if (!parsed) return { error: isLocal(raw) ? "private" : "target", input: raw };
  return { target: parsed.host, from };
}

/** A well-formed host that only exists on a local network, which no probe can reach. */
function isLocal(raw: string): boolean {
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^\[|\]$/g, "");
    return /^[\d.]+$/.test(host) || host.includes(":") || host === "localhost" || /\.(localhost|local|internal)$/.test(host);
  } catch {
    return false;
  }
}

/** Where to run from: each place named, or the default. Several places share the probes out. */
export function locationsFor(from: string[], fallback: Location[], perPlace: number): Location[] {
  if (!from.length) return fallback;
  return from.map((magic) => ({ magic, limit: from.length === 1 ? perPlace : 1 }));
}

// ---------- the API ----------

export class GlobalpingError extends Error {
  constructor(
    readonly code: "rate" | "location" | "target" | "http",
    message: string,
    readonly resetSeconds?: number,
  ) {
    super(message);
  }
}

async function create(body: object, signal: AbortSignal): Promise<{ id: string; remaining: number | null }> {
  const res = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const remaining = Number(res.headers.get("x-ratelimit-remaining") ?? NaN);
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { type?: string; message?: string; params?: Record<string, string> } };
  if (res.status === 429) throw new GlobalpingError("rate", "rate limited", Number(res.headers.get("x-ratelimit-reset") ?? res.headers.get("retry-after") ?? 0));
  if (!res.ok || !json.id) {
    // Validation errors name the field and say what is wrong with it: show that, not the generic message.
    const params = json.error?.params ?? {};
    const reasons = Object.values(params).map((r) => r.replace(/"/g, ""));
    const msg = reasons.length ? reasons.join("; ") : (json.error?.message ?? `HTTP ${res.status}`);
    const code = /no (suitable|matching) .*probes|location/i.test(msg) || "locations" in params ? "location" : "target" in params ? "target" : "http";
    throw new GlobalpingError(code, msg);
  }
  return { id: json.id, remaining: Number.isFinite(remaining) ? remaining : null };
}

/** Polls until the measurement finishes, reporting each state on the way. */
async function poll<R>(id: string, signal: AbortSignal, on: (m: Measurement<R>) => void, timeoutMs = 60000): Promise<Measurement<R>> {
  const started = Date.now();
  for (;;) {
    // Globalping asks clients to poll no faster than every 500 ms.
    await new Promise((r) => setTimeout(r, 500));
    signal.throwIfAborted();
    const res = await fetch(`${API}/${id}`, { signal });
    if (!res.ok) throw new GlobalpingError("http", `HTTP ${res.status}`);
    const m = (await res.json()) as Measurement<R>;
    on(m);
    if (m.status === "finished" || Date.now() - started > timeoutMs) return m;
  }
}

export async function runPing(target: string, locations: Location[], signal: AbortSignal, on: (m: Measurement<PingResult>) => void) {
  const { id, remaining } = await create({ type: "ping", target, locations, measurementOptions: { packets: 4 } }, signal);
  return { measurement: await poll<PingResult>(id, signal, on), remaining };
}

export async function runMtr(target: string, locations: Location[], signal: AbortSignal, on: (m: Measurement<MtrResult>) => void) {
  const { id, remaining } = await create({ type: "mtr", target, locations, measurementOptions: { packets: 3 } }, signal);
  return { measurement: await poll<MtrResult>(id, signal, on, 90000), remaining };
}

// ---------- what it means ----------

/** 0.4 ms, 5.7 ms, 21 ms: a decimal only where it matters. */
export const formatMs = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`;

export const placeOf = (p: Probe) => [p.city, p.country].filter(Boolean).join(", ");

/** Finished probes first, fastest first; those still running keep their order at the end. */
export function sortByLatency<R extends PingResult>(results: Measurement<R>["results"]) {
  const avg = (r: R) => (r.status === "finished" && r.stats?.avg != null ? r.stats.avg : Infinity);
  return [...results].sort((a, b) => avg(a.result) - avg(b.result));
}

export function assessPing(results: Measurement<PingResult>["results"], v: Messages["gping"]["verdicts"] = en.gping.verdicts): Finding[] {
  const done = results.filter((r) => r.result.status === "finished");
  if (!done.length) return [{ tone: "warn", text: v.noProbes }];
  const answered = done.filter((r) => r.result.stats?.avg != null);
  if (!answered.length) return [{ tone: "warn", text: v.noReply }];
  const out: Finding[] = [];
  const sorted = sortByLatency(answered);
  const near = sorted[0]!;
  const far = sorted.at(-1)!;
  out.push({ tone: "info", text: v.range(placeOf(near.probe), formatMs(near.result.stats!.avg!), placeOf(far.probe), formatMs(far.result.stats!.avg!)) });
  const lossy = done.filter((r) => (r.result.stats?.loss ?? 0) > 0 && r.result.stats?.avg != null);
  if (lossy.length) out.push({ tone: "warn", text: v.loss(lossy.map((r) => placeOf(r.probe)).join(", ")) });
  const silent = done.length - answered.length;
  if (silent) out.push({ tone: "dim", text: v.partial(silent, done.length) });
  return out;
}

/** The networks a path crosses, in order, each once. */
export function pathNetworks(hops: Hop[]): number[] {
  const out: number[] = [];
  for (const h of hops) for (const asn of h.asn) if (out.at(-1) !== asn && !out.includes(asn)) out.push(asn);
  return out;
}

export function assessTrace(r: MtrResult, target: string, v: Messages["trace"]["verdicts"] = en.trace.verdicts): Finding[] {
  const hops = r.hops ?? [];
  if (r.status !== "finished" || !hops.length) return [{ tone: "warn", text: v.failed }];
  const out: Finding[] = [];
  const last = hops.at(-1)!;
  const reached = !!last.resolvedAddress && (last.resolvedAddress === r.resolvedAddress || last.resolvedAddress === target) && (last.stats.loss ?? 100) < 100;
  if (reached) out.push({ tone: "ok", text: v.reached(hops.length, formatMs(last.stats.avg ?? 0)) });
  else {
    const lastSeen = [...hops].reverse().findIndex((h) => h.resolvedAddress);
    out.push({ tone: "warn", text: v.notReached(lastSeen === -1 ? 0 : hops.length - lastSeen) });
  }
  const nets = pathNetworks(hops);
  if (nets.length) out.push({ tone: "info", text: v.networks(nets.map((n) => `AS${n}`).join(" → ")) });
  if (hops.some((h) => !h.resolvedAddress)) out.push({ tone: "dim", text: v.silentHops });
  return out;
}
