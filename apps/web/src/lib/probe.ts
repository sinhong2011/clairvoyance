// Checks that only the browser can run: which address each IP family leaves
// from, and what the browser itself says about where it is.

export type Trace = {
  ip: string;
  /** Country the edge placed this address in. */
  loc: string | null;
  colo: string | null;
  /** "on" when the request came through Cloudflare WARP. */
  warp: string | null;
  http: string | null;
  tls: string | null;
  /** Round trip of the probe request, in ms. */
  ms: number;
};

export type ProbeState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "ok"; trace: Trace }
  | { status: "fail"; error: string };

// Cloudflare's resolver addresses answer /cdn-cgi/trace with CORS open, and an
// address literal pins the IP family the request goes out on.
const TRACE_V4 = "https://1.0.0.1/cdn-cgi/trace";
const TRACE_V6 = "https://[2606:4700:4700::1111]/cdn-cgi/trace";

export function parseTrace(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of body.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  return out;
}

async function trace(url: string, signal?: AbortSignal): Promise<Trace> {
  const started = performance.now();
  const timeout = AbortSignal.timeout(4500);
  const res = await fetch(url, {
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const t = parseTrace(await res.text());
  if (!t.ip) throw new Error("no address in the answer");
  return {
    ip: t.ip,
    loc: t.loc ?? null,
    colo: t.colo ?? null,
    warp: t.warp ?? null,
    http: t.http ?? null,
    tls: t.tls ?? null,
    ms: Math.round(performance.now() - started),
  };
}

export const probeV4 = (signal?: AbortSignal) => trace(TRACE_V4, signal);
export const probeV6 = (signal?: AbortSignal) => trace(TRACE_V6, signal);

export function describeError(err: unknown): string {
  if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return err.name === "TimeoutError" ? "timed out" : "cancelled";
  }
  if (err instanceof TypeError) return "unreachable";
  return err instanceof Error ? err.message : String(err);
}

export type BrowserInfo = {
  timezone: string | null;
  languages: string[];
  platform: string | null;
  screen: string;
  cores: number | null;
  memoryGb: number | null;
  gpc: boolean;
  dnt: boolean;
  webdriver: boolean;
  cookies: boolean;
};

export function readBrowser(): BrowserInfo {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    globalPrivacyControl?: boolean;
    userAgentData?: { platform?: string };
  };
  return {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    languages: [...(nav.languages ?? [nav.language])].filter(Boolean),
    platform: nav.userAgentData?.platform || nav.platform || null,
    screen: `${screen.width}×${screen.height} @${window.devicePixelRatio}x`,
    cores: nav.hardwareConcurrency ?? null,
    memoryGb: nav.deviceMemory ?? null,
    gpc: nav.globalPrivacyControl === true,
    dnt: nav.doNotTrack === "1",
    webdriver: nav.webdriver === true,
    cookies: nav.cookieEnabled,
  };
}

/** The state of a check that runs in the browser. */
export type Check<T> =
  | { status: "idle" }
  | { status: "running" }
  | { status: "ok"; value: T }
  | { status: "fail"; error: string };
