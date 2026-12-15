// Commands built on Cloudflare's own edge: the TLS handshake and headers it
// saw, fetching a URL from the edge, a WebSocket echo for latency, and shared
// reports kept in Workers KV. Words go in views, `(m) => m.…`, so printed
// output follows a language switch.

import { parseCheckTarget, type CheckResult, type Connection, type ReportInput, type ReportProbe } from "@clairvoyance/core";
import { createSignal, For } from "solid-js";
import type { Session } from "./commands";
import { analyze, analyzeTransport, mark } from "./findings";
import { pingStats, sparkline } from "./format";
import { errorText, locale, t, tNow, type Messages } from "./i18n";
import { describeError, type ProbeState } from "./probe";
import type { IO } from "./terminal";

/** Transport findings of some kinds, worked out again as they render. */
function printTransport(io: IO, c: Connection, kinds: string[]) {
  io.node(() => (
    <For each={analyzeTransport(c, t().findings).filter((f) => f.kind && kinds.includes(f.kind))}>
      {(f) => (
        <div class={`term-line whitespace-pre-wrap break-words tone-${f.tone}`}>
          {mark(f.tone)} {f.text}
        </div>
      )}
    </For>
  ));
}

// ---------- tls ----------

export function printTls(io: IO, c: Connection | null) {
  if (!c) return io.print((m) => m.tls.none, "warn");
  const pq = c.tls.postQuantum;
  io.kv([
    [(m) => m.tls.protocol, (m) => [c.edge.httpProtocol, c.edge.tlsVersion].filter(Boolean).join(m.tls.over) || m.tls.unknown],
    [(m) => m.tls.cipher, (m) => c.edge.tlsCipher ?? m.tls.unknown],
    [
      (m) => m.tls.keyExchange,
      (m) => (c.tls.keyExchange ? `${c.tls.keyExchange}  ${pq ? m.tls.postQuantum : m.tls.classical}` : m.tls.notReported),
      pq ? "ok" : pq === false ? "warn" : "dim",
    ],
    [(m) => m.tls.hello, (m) => (c.tls.helloLength ? m.tls.bytes(c.tls.helloLength) : m.tls.unknown)],
    [(m) => m.tls.ciphers, (m) => c.tls.ciphersSha1 ?? m.tls.unknown, "dim"],
    [(m) => m.tls.extensions, (m) => c.tls.extensionsSha1 ?? m.tls.unknown, "dim"],
  ]);
  io.print((m) => m.tls.explain, "dim");
  printTransport(io, c, ["tls"]);
}

// ---------- headers ----------

export function printHeaders(io: IO, c: Connection | null) {
  if (!c) return io.print((m) => m.tls.none, "warn");
  if (c.client.headerOrder?.length) {
    io.print((m) => m.headers.order, "dim");
    io.print(c.client.headerOrder.join(" → "));
  } else {
    io.print((m) => m.headers.noOrder, "dim");
  }
  io.blank();
  const p = c.proxy;
  io.kv([
    ["x-forwarded-for", (m) => (p.forwardedFor.length ? p.forwardedFor.join(", ") : m.headers.onlyYou), p.forwardedFor.length ? "warn" : "ok"],
    ["via", (m) => p.via ?? m.headers.none, p.via ? "warn" : "ok"],
    ["forwarded", (m) => p.forwarded ?? m.headers.none, p.forwarded ? "warn" : "ok"],
    ...p.other.map(([k, v]) => [k, v, "warn"] as const),
  ]);
  if (!analyzeTransport(c).some((f) => f.kind === "proxy")) io.print((m) => m.headers.clean, "ok");
  printTransport(io, c, ["proxy", "http"]);
}

// ---------- check ----------

export async function runCheck(args: string[], io: IO) {
  const input = args.join(" ").trim();
  if (!input) return io.print((m) => m.check.usage, "dim");
  const target = parseCheckTarget(input);
  if (!target) return io.print((m) => m.check.invalid(input), "err");

  const edgeTask = io.task((m) => (
    <>
      {m.check.edge} <span class="tone-dim">{m.check.fromCloudflare(target.host)}</span>
    </>
  ));
  const youTask = io.task((m) => (
    <>
      {m.check.you} <span class="tone-dim">{m.check.fromBrowser(target.host)}</span>
    </>
  ));

  const edge = (async (): Promise<CheckResult | null> => {
    try {
      const res = await fetch(`/api/check?url=${encodeURIComponent(target.url)}`, { signal: io.signal });
      const body = (await res.json().catch(() => ({}))) as CheckResult & { error?: string; detail?: string };
      if (!res.ok) {
        const why = body.detail ?? body.error ?? `HTTP ${res.status}`;
        edgeTask.fail((m) => (res.status === 429 ? m.errors.rateLimited : why));
        return null;
      }
      const where = (m: Messages) => (body.colo ? m.check.from(body.colo) : "");
      if (body.error) edgeTask.fail((m) => `${errorText(body.error, m)}${where(m)}`);
      else if (!body.ok) edgeTask.fail((m) => `HTTP ${body.status} ${body.statusText ?? ""}`.trim() + ` · ${body.ms}ms${where(m)}`);
      else
        edgeTask.done(
          (m) => `HTTP ${body.status}${body.redirects ? m.check.redirects(body.redirects) : ""} · ${body.ms}ms${where(m)}${body.server ? ` · ${body.server}` : ""}`,
        );
      return body;
    } catch (err) {
      const code = describeError(err);
      edgeTask.fail((m) => errorText(code, m));
      return null;
    }
  })();

  // A browser on an https page cannot fetch plain http, so it tries https.
  const browserUrl = target.url.replace(/^http:/, "https:");
  const you = (async (): Promise<boolean> => {
    const started = performance.now();
    try {
      // no-cors: any HTTP answer counts as reachable; only a network-level
      // failure (DNS block, firewall, reset, ad blocker) rejects.
      await fetch(browserUrl, {
        mode: "no-cors",
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.any([io.signal, AbortSignal.timeout(8000)]),
      });
      const ms = Math.round(performance.now() - started);
      youTask.done((m) => `${m.check.reachable} · ${ms}ms${browserUrl !== target.url ? m.check.overHttps : ""}`);
      return true;
    } catch (err) {
      const why = describeError(err);
      youTask.fail((m) => (why === "unreachable" ? m.check.blocked : errorText(why, m)));
      return false;
    }
  })();

  const [e, y] = await Promise.all([edge, you]);
  if (io.signal.aborted) return;
  io.blank();
  const edgeUp = !!e && !e.error && e.ok;
  const serverError = !!e && !e.error && !e.ok;
  const host = target.host;
  if (edgeUp && y) io.print((m) => m.check.up(host, e?.colo ?? ""), "ok");
  else if (edgeUp && !y) io.print((m) => m.check.justYou(host), "warn");
  else if (serverError) io.print((m) => m.check.serverError(e!.status ?? 0), "warn");
  else if (!e) io.print((m) => m.check.edgeFailed, "dim");
  else if (y) io.print((m) => m.check.blockedFromCloudflare(e.colo), "info");
  else io.print((m) => m.check.down(host), "err");
}

// ---------- ping ----------

export async function runPing(args: string[], io: IO) {
  const count = Math.min(100, Math.max(5, Number(args[0]) || 20));
  const [samples, setSamples] = createSignal<Array<number | null>>([]);
  const [colo, setColo] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal<"connecting" | "running" | "done" | "fail">("connecting");
  /** Why it stopped, as a message key, so it is read in the active language. */
  const [error, setError] = createSignal<"cancelled" | "noSocket" | null>(null);

  io.node(() => {
    const stats = () => pingStats(samples());
    const l = () => t().ping;
    return (
      <div class="term-line whitespace-pre-wrap break-words">
        <span class={status() === "fail" ? "tone-err" : status() === "done" ? "tone-ok" : "tone-info"}>
          {status() === "done" ? "✓" : status() === "fail" ? "✗" : <span class="term-spinner" />}
        </span>{" "}
        {l().label} <span class="tone-dim">{l().via(colo() ?? "…")}</span>
        {"  "}
        <span class="tone-info">{sparkline(samples())}</span>
        <span class="tone-dim">
          {"  "}
          {samples().length}/{count}
        </span>
        {stats() ? (
          <span>
            {"  "}
            {l().min} {stats()!.min.toFixed(1)} · {l().avg} {stats()!.avg.toFixed(1)} · {l().max} {stats()!.max.toFixed(1)} ·{" "}
            <span class={stats()!.jitter > 30 ? "tone-warn" : undefined}>
              {l().jitter} {stats()!.jitter.toFixed(1)}
            </span>{" "}
            ms · <span class={stats()!.loss > 0 ? "tone-warn" : undefined}>
              {l().loss} {stats()!.loss.toFixed(0)}%
            </span>
          </span>
        ) : null}
        {error() ? (
          <span class="tone-err">
            {"  "}
            {error() === "cancelled" ? t().errors.cancelled : l().noSocket}
          </span>
        ) : null}
      </div>
    );
  });

  const url = new URL("/api/ws/ping", location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(url);
  const values: Array<number | null> = [];
  let waiting: { seq: number; resolve: (ms: number | null) => void; sent: number } | null = null;

  const finish = (s: "done" | "fail", why?: "cancelled" | "noSocket") => {
    setStatus(s);
    if (why) setError(why);
    if (ws.readyState <= WebSocket.OPEN) ws.close();
  };
  io.signal.addEventListener("abort", () => {
    waiting?.resolve(null);
    finish("fail", "cancelled");
  });

  ws.addEventListener("message", (e) => {
    const data = String(e.data);
    if (data.startsWith("{")) {
      try {
        const hello = JSON.parse(data) as { colo?: string };
        if (hello.colo) setColo(hello.colo);
      } catch {
        // not the hello frame
      }
      return;
    }
    const seq = Number(data.split(":")[1]);
    if (waiting && seq === waiting.seq) waiting.resolve(performance.now() - waiting.sent);
  });

  const opened = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 5000);
    ws.addEventListener("open", () => (clearTimeout(timer), resolve(true)), { once: true });
    ws.addEventListener("error", () => (clearTimeout(timer), resolve(false)), { once: true });
  });
  if (!opened) return finish("fail", "noSocket");
  setStatus("running");

  for (let seq = 0; seq < count && !io.signal.aborted; seq++) {
    const rtt = await new Promise<number | null>((resolve) => {
      const sent = performance.now();
      const timer = setTimeout(() => resolve(null), 2000);
      waiting = { seq, sent, resolve: (ms) => (clearTimeout(timer), resolve(ms)) };
      ws.send(`p:${seq}`);
    });
    waiting = null;
    values.push(rtt === null ? null : Math.round(rtt * 10) / 10);
    setSamples([...values]);
    await new Promise((r) => setTimeout(r, 120));
  }
  if (!io.signal.aborted) finish("done");
}

// ---------- share ----------

const STORE_KEY = "clairvoyance:reports";
type Owned = Record<string, { token: string; expiresAt: string }>;

function readOwned(): Owned {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Owned;
  } catch {
    return {};
  }
}
function writeOwned(owned: Owned) {
  try {
    // Forget reports that have expired anyway.
    const now = Date.now();
    for (const [id, r] of Object.entries(owned)) if (Date.parse(r.expiresAt) < now) delete owned[id];
    localStorage.setItem(STORE_KEY, JSON.stringify(owned));
  } catch {
    // Storage blocked: the link still works, it just can't be deleted from here.
  }
}

export function toReportProbe(p: ProbeState): ReportProbe {
  if (p.status === "ok") return { status: "ok", ip: p.trace.ip, loc: p.trace.loc, colo: p.trace.colo, ms: p.trace.ms };
  if (p.status === "fail") return { status: "fail", error: p.error };
  return { status: "idle" };
}

export async function runShare(session: Session, args: string[], io: IO) {
  const arg = (args[0] ?? "7d").toLowerCase();
  const days = { "1d": 1, "7d": 7, "30d": 30 }[arg];
  if (!days) return io.print((m) => m.share.usage, "dim");
  const connection = session.connection();
  if (!connection) return io.print((m) => m.share.nothing, "warn");

  const browser = session.browser();
  const body: ReportInput = {
    connection,
    probes: { ipv4: toReportProbe(session.v4()), ipv6: toReportProbe(session.v6()) },
    browser: browser ? { timezone: browser.timezone, languages: browser.languages, platform: browser.platform } : null,
    // A report keeps its findings in the language it was taken in.
    findings: analyze({ connection, v4: session.v4(), v6: session.v6(), browser }, tNow().findings).map(({ tone, text }) => ({ tone, text })),
    days,
  };
  const task = io.task((m) => (
    <>
      share <span class="tone-dim">{m.share.saving(days)}</span>
    </>
  ));
  try {
    const res = await fetch("/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: io.signal,
    });
    const out = (await res.json().catch(() => ({}))) as { id?: string; deleteToken?: string; expiresAt?: string; error?: string; detail?: string };
    if (!res.ok || !out.id || !out.deleteToken || !out.expiresAt) {
      const why = out.detail ?? out.error ?? `HTTP ${res.status}`;
      task.fail((m) => (res.status === 429 ? m.errors.rateLimited : why));
      return;
    }
    const { id, expiresAt } = out;
    const owned = readOwned();
    owned[id] = { token: out.deleteToken, expiresAt };
    writeOwned(owned);
    const link = `${location.origin}/r/${id}`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      // Clipboard needs focus and permission; the link is printed anyway.
    }
    task.done(copied ? (m) => m.share.copied : undefined);
    io.kv([
      [(m) => m.share.link, () => <a class="tone-info underline underline-offset-4" href={link} target="_blank" rel="noreferrer">{link}</a>],
      [(m) => m.share.expires, () => new Date(expiresAt).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })],
    ]);
    io.print((m) => m.share.warning(id), "warn");
  } catch (err) {
    const code = describeError(err);
    task.fail((m) => errorText(code, m));
  }
}

export async function runUnshare(args: string[], io: IO) {
  const owned = readOwned();
  const id = args[0] ?? Object.entries(owned).sort((a, b) => a[1].expiresAt.localeCompare(b[1].expiresAt)).at(-1)?.[0];
  if (!id) return io.print((m) => m.unshare.none, "dim");
  const entry = owned[id];
  if (!entry) return io.print((m) => m.unshare.notYours(id), "err");
  const res = await fetch(`/api/report/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${entry.token}` },
    signal: io.signal,
  });
  if (res.status === 204 || res.status === 404) {
    delete owned[id];
    writeOwned(owned);
    io.print((m) => (res.status === 204 ? m.unshare.deleted(id) : m.unshare.expired(id)), "ok");
  } else {
    io.print(`unshare: HTTP ${res.status}`, "err");
  }
}

export const sharedReportIds = () => Object.keys(readOwned());
