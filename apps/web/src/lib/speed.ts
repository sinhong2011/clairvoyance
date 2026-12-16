// Speed test against speed.cloudflare.com, the endpoints Cloudflare's own test
// uses. They answer with CORS and Timing-Allow-Origin open, so Resource Timing
// gives each request's real timeline, and Server-Timing says how long the
// server itself took. The method follows Cloudflare's: idle latency from
// empty requests, then downloads and uploads that grow until one takes long
// enough to measure, then the 90th percentile of those. Latency is sampled
// during the downloads too, which shows bufferbloat.

import type { Finding } from "./findings";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["speed"]["verdicts"];

export const SPEED_HOST = "speed.cloudflare.com";
const BASE = `https://${SPEED_HOST}`;

export type SpeedPlan = {
  latencySamples: number;
  /** Phase budgets in ms: no new request starts after this. */
  downloadMs: number;
  uploadMs: number;
  downloadSizes: number[];
  uploadSizes: number[];
  /** Stop a phase once it has moved this many bytes. */
  downloadCap: number;
  uploadCap: number;
};

export const FULL: SpeedPlan = {
  latencySamples: 20,
  downloadMs: 8000,
  uploadMs: 6000,
  downloadSizes: [1e5, 1e6, 1e7, 2.5e7, 1e8],
  uploadSizes: [1e5, 1e6, 1e7, 2.5e7],
  downloadCap: 2.5e8,
  uploadCap: 6e7,
};

/** For metered connections: smaller files, shorter phases. */
export const QUICK: SpeedPlan = {
  latencySamples: 10,
  downloadMs: 4000,
  uploadMs: 4000,
  downloadSizes: [1e5, 1e6, 1e7],
  uploadSizes: [1e5, 1e6, 5e6],
  downloadCap: 3e7,
  uploadCap: 1e7,
};

/** A transfer shorter than this is mostly connection overhead, so it only sizes the next one. */
export const MIN_MEASURE_MS = 250;
/** Grow the file while a transfer finishes faster than this. */
const GROW_BELOW_MS = 1200;

export type Transfer = { bytes: number; ms: number; bps: number };

export type SpeedResult = {
  colo: string | null;
  latency: number[];
  loaded: number[];
  download: Transfer[];
  upload: Transfer[];
  /** Bytes moved in both directions. */
  bytes: number;
};

// ---------- the numbers ----------

/** The p-th percentile (0–1) by linear interpolation. Null when empty. */
export function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
}

/** Mean change between consecutive samples, as ping reports it. */
export function jitter(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i]! - values[i - 1]!);
  return sum / (values.length - 1);
}

/**
 * The speed of a direction: the 90th percentile of the transfers long enough
 * to measure, or the fastest one when none was (a very slow or very short test).
 */
export function throughput(transfers: readonly Transfer[]): number | null {
  if (!transfers.length) return null;
  const long = transfers.filter((t) => t.ms >= MIN_MEASURE_MS).map((t) => t.bps);
  return long.length ? percentile(long, 0.9) : Math.max(...transfers.map((t) => t.bps));
}

export type SpeedSummary = {
  latency: number | null;
  jitter: number | null;
  loaded: number | null;
  download: number | null;
  upload: number | null;
};

export function summarizeSpeed(r: Pick<SpeedResult, "latency" | "loaded" | "download" | "upload">): SpeedSummary {
  return {
    latency: percentile(r.latency, 0.5),
    jitter: jitter(r.latency),
    loaded: percentile(r.loaded, 0.5),
    download: throughput(r.download),
    upload: throughput(r.upload),
  };
}

/** What the numbers are good for, in the language of `v`. */
export function assessSpeed(s: SpeedSummary, v: Verdicts = en.speed.verdicts): Finding[] {
  const out: Finding[] = [];
  const mbps = (bps: number | null) => (bps ?? 0) / 1e6;
  if (s.download !== null) {
    const d = mbps(s.download);
    out.push(d >= 25 ? { tone: "ok", text: v.stream4k } : d >= 5 ? { tone: "ok", text: v.streamHd } : { tone: "warn", text: v.streamLow });
  }
  if (s.latency !== null && s.upload !== null) {
    const steady = s.latency < 150 && (s.jitter ?? 0) < 30;
    if (mbps(s.upload) >= 3 && steady) out.push({ tone: "ok", text: v.callsOk });
    else out.push({ tone: "warn", text: mbps(s.upload) < 3 ? v.callsUpload : v.callsLatency });
  }
  if (s.latency !== null) {
    const j = s.jitter ?? 0;
    if (s.latency < 50 && j < 10) out.push({ tone: "ok", text: v.gamingGood });
    else if (s.latency < 100 && j < 20) out.push({ tone: "info", text: v.gamingOk });
    else out.push({ tone: "warn", text: v.gamingBad });
  }
  if (s.latency !== null && s.loaded !== null) {
    const rise = s.loaded - s.latency;
    if (rise >= 100) out.push({ tone: "warn", text: v.bloatHigh(Math.round(rise)) });
    else if (rise >= 30) out.push({ tone: "info", text: v.bloatSome(Math.round(rise)) });
    else out.push({ tone: "ok", text: v.bloatNone });
  }
  return out;
}

/** The next file size: grow while transfers finish quickly, and never past the budget. */
export function nextSize(sizes: readonly number[], current: number, lastMs: number): number {
  const i = sizes.indexOf(current);
  return lastMs < GROW_BELOW_MS && i >= 0 && i < sizes.length - 1 ? sizes[i + 1]! : current;
}

// ---------- the requests ----------

let seq = 0;
const url = (path: string) => `${BASE}${path}${path.includes("?") ? "&" : "?"}r=${Date.now().toString(36)}${(seq++).toString(36)}`;

/** The request's timeline, when the browser kept one (it needs Timing-Allow-Origin). */
function timing(u: string): PerformanceResourceTiming | null {
  const entries = performance.getEntriesByName(u, "resource") as PerformanceResourceTiming[];
  const e = entries.at(-1);
  return e && e.requestStart > 0 && e.responseStart > 0 ? e : null;
}

/** What the server says it spent on the request. */
const serverMs = (e: PerformanceResourceTiming) => Math.max(0, ...(e.serverTiming ?? []).map((s) => s.duration));

/** One empty request: the round trip without the server's own time. */
export async function latencyOnce(signal: AbortSignal): Promise<{ ms: number; colo: string | null }> {
  const u = url("/__down?bytes=0");
  const started = performance.now();
  const res = await fetch(u, { cache: "no-store", credentials: "omit", signal });
  await res.arrayBuffer();
  const e = timing(u);
  const ms = e ? e.responseStart - e.requestStart - serverMs(e) : performance.now() - started;
  return { ms: Math.max(0, ms), colo: res.headers.get("cf-meta-colo") };
}

/** Downloads `bytes`, calling `progress` with the bytes so far as they arrive. */
export async function downloadOnce(bytes: number, signal: AbortSignal, progress?: (got: number, ms: number) => void): Promise<Transfer> {
  const u = url(`/__down?bytes=${bytes}`);
  const started = performance.now();
  const res = await fetch(u, { cache: "no-store", credentials: "omit", signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.byteLength;
    progress?.(got, performance.now() - started);
  }
  const e = timing(u);
  // From sending the request to the last byte: one round trip plus the transfer.
  const ms = e ? e.responseEnd - e.requestStart - serverMs(e) : performance.now() - started;
  return { bytes: got, ms, bps: ms > 0 ? (got * 8) / (ms / 1000) : 0 };
}

const zeros = new Map<number, Uint8Array<ArrayBuffer>>();

/** Uploads `bytes`. text/plain keeps it a simple request: no preflight. */
export async function uploadOnce(bytes: number, signal: AbortSignal): Promise<Transfer> {
  const u = url("/__up");
  let body = zeros.get(bytes);
  if (!body) zeros.set(bytes, (body = new Uint8Array(bytes)));
  const started = performance.now();
  const res = await fetch(u, { method: "POST", body, headers: { "content-type": "text/plain" }, cache: "no-store", credentials: "omit", signal });
  await res.arrayBuffer();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const e = timing(u);
  // The server reads the body as it arrives, so its time is the upload: keep it.
  const ms = e ? e.responseStart - e.requestStart : performance.now() - started;
  return { bytes, ms, bps: ms > 0 ? (bytes * 8) / (ms / 1000) : 0 };
}

export type SpeedPhase = "latency" | "download" | "upload" | "done";

export type SpeedEvents = {
  phase(p: SpeedPhase): void;
  colo(c: string): void;
  latency(ms: number): void;
  loaded(ms: number): void;
  /** A transfer in progress, in bits per second, before it is final. */
  live(direction: "download" | "upload", bps: number): void;
  transfer(direction: "download" | "upload", t: Transfer): void;
};

/** Runs the whole test. Throws when the first request cannot reach the server. */
export async function runSpeedTest(plan: SpeedPlan, signal: AbortSignal, on: SpeedEvents): Promise<SpeedResult> {
  const result: SpeedResult = { colo: null, latency: [], loaded: [], download: [], upload: [], bytes: 0 };

  on.phase("latency");
  // The first request also opens the connection: it does not count.
  const first = await latencyOnce(signal);
  if (first.colo) on.colo((result.colo = first.colo));
  for (let i = 0; i < plan.latencySamples && !signal.aborted; i++) {
    const { ms } = await latencyOnce(signal);
    result.latency.push(ms);
    on.latency(ms);
  }

  on.phase("download");
  // Latency while the line is busy, sampled alongside the downloads.
  const busy = new AbortController();
  const both = AbortSignal.any([signal, busy.signal]);
  const sampler = (async () => {
    while (!both.aborted) {
      await new Promise((r) => setTimeout(r, 400));
      if (both.aborted) break;
      try {
        const { ms } = await latencyOnce(both);
        if (!busy.signal.aborted) {
          result.loaded.push(ms);
          on.loaded(ms);
        }
      } catch {
        // Cancelled with the phase, or a lost sample: neither counts.
      }
    }
  })();
  try {
    await transfers(plan.downloadSizes, plan.downloadMs, plan.downloadCap, signal, async (size) => {
      const t = await downloadOnce(size, signal, (got, ms) => ms > 50 && on.live("download", (got * 8) / (ms / 1000)));
      result.download.push(t);
      result.bytes += t.bytes;
      on.transfer("download", t);
      return t;
    });
  } finally {
    busy.abort();
    await sampler;
  }

  on.phase("upload");
  await transfers(plan.uploadSizes, plan.uploadMs, plan.uploadCap, signal, async (size) => {
    const t = await uploadOnce(size, signal);
    result.upload.push(t);
    result.bytes += t.bytes;
    on.transfer("upload", t);
    return t;
  });

  on.phase("done");
  return result;
}

/** Transfers one after another, growing the file, until the time or byte budget runs out. */
async function transfers(sizes: number[], budgetMs: number, cap: number, signal: AbortSignal, once: (size: number) => Promise<Transfer>) {
  const started = performance.now();
  let size = sizes[0]!;
  let moved = 0;
  let best = 0;
  while (!signal.aborted && performance.now() - started < budgetMs && moved + size <= cap) {
    const t = await once(size);
    moved += t.bytes;
    best = Math.max(best, t.bps);
    // Do not start a file that would run far past the budget. Small files
    // understate the line (TCP is still ramping up), so go by the best speed yet.
    const left = budgetMs + 1000 - (performance.now() - started);
    const eta = (bytes: number) => (best > 0 ? ((bytes * 8) / best) * 1000 : Infinity);
    const grown = nextSize(sizes, size, t.ms);
    if (eta(grown) <= left) size = grown;
    else if (eta(size) > left) break;
  }
}
