// `wifi`: a hub for everything a browser can say about a Wi-Fi link. Every
// measurement goes straight from this browser to Cloudflare's public speed
// endpoints, never through clairvoyance's own Workers. The QR code and the
// passwords are made right here and never leave the page.

import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { encode } from "uqr";
import { printFindings } from "./commands";
import { sparkline } from "./format";
import { t, tNow } from "./i18n";
import { runSpeed, Spinner, Status } from "./net-commands";
import { describeError } from "./probe";
import { latencyOnce, SPEED_HOST } from "./speed";
import type { IO } from "./terminal";
import {
  assessQuality,
  classifyReach,
  entropyBits,
  generatePassword,
  gradeQuality,
  isTrace,
  parseMinutes,
  parsePassLength,
  parseQrArgs,
  readLinkHints,
  strengthOf,
  summarizeQuality,
  wifiPayload,
  type Grade,
} from "./wifi";

const SAMPLES = 30;
const TIMEOUT_MS = 3000;
const ms = (v: number | null) => (v === null ? "…" : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`);
const gradeTone = (g: Grade | null) => (g === "A" || g === "B" ? "tone-ok" : g === "C" ? "tone-info" : g ? "tone-warn" : "tone-dim");

/** One round trip to Cloudflare's edge: ms, or null when it got no answer in time. */
async function probeOnce(signal: AbortSignal): Promise<{ ms: number | null; colo: string | null }> {
  try {
    const r = await latencyOnce(AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]));
    return { ms: r.ms, colo: r.colo };
  } catch {
    return { ms: null, colo: null };
  }
}

const sleep = (time: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = setTimeout(resolve, time);
    signal.addEventListener("abort", () => (clearTimeout(id), resolve()), { once: true });
  });

// ---------- entry ----------

export async function runWifi(args: string[], io: IO) {
  const [sub = "", ...rest] = args;
  switch (sub.toLowerCase()) {
    case "":
    case "quality":
    case "check":
      return overview(io);
    case "speed":
      return runSpeed(rest, io);
    case "bloat":
    case "bufferbloat":
      // The quick speed test already samples latency under load.
      return runSpeed(["quick"], io);
    case "monitor":
    case "watch":
      return monitor(rest, io);
    case "qr":
      return qr(rest, io);
    case "pass":
    case "password":
      return pass(rest, io);
    case "captive":
    case "portal":
      return captive(io);
    default:
      return io.print((m) => m.wifi.usage, "dim");
  }
}

export const WIFI_SUBCOMMANDS = ["quality", "speed", "bloat", "monitor", "qr", "pass", "captive"];

// ---------- overview ----------

async function overview(io: IO) {
  const hints = readLinkHints();
  const [phase, setPhase] = createSignal<"run" | "ok" | "fail">("run");
  const [samples, setSamples] = createSignal<Array<number | null>>([]);
  const [colo, setColo] = createSignal<string | null>(null);
  const acc: Array<number | null> = [];

  io.node(() => {
    const l = () => t().wifi;
    const q = () => summarizeQuality(samples());
    const grade = () => (phase() === "run" ? null : gradeQuality(q()));
    const rows = (): Array<[string, JSX.Element]> => {
      const out: Array<[string, JSX.Element]> = [];
      const known = hints.type || hints.effective || hints.downlink !== null;
      if (known) {
        out.push([l().link, [hints.type, hints.effective?.toUpperCase()].filter(Boolean).join(" · ") || "–"]);
        if (hints.downlink !== null) out.push([l().downlink, `${hints.downlink} Mbps`]);
        if (hints.rtt !== null) out.push([l().rtt, `${hints.rtt} ms`]);
        if (hints.saveData) out.push([l().saver, l().saverOn]);
      } else {
        out.push([l().link, <span class="tone-dim">{l().noHints}</span>]);
      }
      out.push([
        l().latency,
        <>
          <Show when={phase() === "run"}>
            <Spinner />{" "}
          </Show>
          <span class="font-semibold text-foreground">{ms(q().median)}</span>
          <span class="tone-info">
            {"  "}
            {sparkline(samples().slice(-40))}
          </span>
        </>,
      ]);
      out.push([l().jitter, <span>{ms(q().jitter)}</span>]);
      out.push([
        l().loss,
        <span class={q().loss >= 1.5 ? "tone-warn" : undefined}>
          {q().sent ? `${q().loss < 10 ? q().loss.toFixed(1) : Math.round(q().loss)}%` : "…"}
          <span class="tone-dim">{q().sent ? `  ${l().lost(q().sent - q().received, q().sent)}` : ""}</span>
        </span>,
      ]);
      out.push([
        l().grade,
        grade() ? <span class={`font-semibold ${gradeTone(grade())}`}>{grade()}</span> : <span class="tone-dim">…</span>,
      ]);
      return out;
    };
    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={phase()} />
          <span class="min-w-0 break-words">
            {l().label} <span class="tone-dim">{l().via(SPEED_HOST, colo())}</span>
          </span>
        </div>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch] ps-5">
          <For each={rows()}>
            {(row) => (
              <>
                <span class="tone-dim whitespace-pre">{row[0]}</span>
                <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{row[1]}</span>
              </>
            )}
          </For>
        </div>
      </div>
    );
  });

  // The first request also opens the connection: it does not count.
  const warm = await probeOnce(io.signal);
  if (warm.colo) setColo(warm.colo);
  for (let i = 0; i < SAMPLES && !io.signal.aborted; i++) {
    const r = await probeOnce(io.signal);
    if (io.signal.aborted) break;
    acc.push(r.ms);
    setSamples([...acc]);
  }
  if (io.signal.aborted) return setPhase("fail");
  const q = summarizeQuality(acc);
  setPhase(q.median === null ? "fail" : "ok");
  printFindings(io, (m) => assessQuality(q, m.wifi.verdicts));
  io.print((m) => m.wifi.next, "dim");
}

// ---------- monitor ----------

async function monitor(args: string[], io: IO) {
  const minutes = parseMinutes(args[0]);
  if (minutes === null) return io.print((m) => m.wifi.usage, "dim");
  const total = Math.round(minutes * 60);
  const [samples, setSamples] = createSignal<Array<number | null>>([]);
  const [running, setRunning] = createSignal(true);
  const acc: Array<number | null> = [];

  io.node(() => {
    const l = () => t().wifi.monitor;
    const q = () => summarizeQuality(samples());
    const last = () => samples().at(-1) ?? null;
    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={running() ? "run" : "ok"} />
          <span class="min-w-0 break-words">
            {l().label(minutes)} <span class="tone-dim">{`${samples().length}/${total} s`}</span>
          </span>
        </div>
        <div class="ps-5">
          <div class="tone-info min-w-0 whitespace-pre-wrap wrap-anywhere">{sparkline(samples().slice(-40))}</div>
          <div class="tone-dim whitespace-pre-wrap">
            <span class={last() === null && samples().length ? "tone-warn" : "text-foreground"}>{samples().length ? (last() === null ? l().lostNow : ms(last())) : "…"}</span>
            {samples().length
              ? `   ${l().min} ${ms(q().min)}   ${l().avg} ${ms(q().median)}   ${l().max} ${ms(q().max)}   ${l().loss} ${q().loss.toFixed(q().loss < 10 ? 1 : 0)}%`
              : ""}
          </div>
        </div>
      </div>
    );
  });

  for (let i = 0; i < total && !io.signal.aborted; i++) {
    const started = performance.now();
    const r = await probeOnce(io.signal);
    if (io.signal.aborted) break;
    acc.push(r.ms);
    setSamples([...acc]);
    await sleep(Math.max(0, 1000 - (performance.now() - started)), io.signal);
  }
  setRunning(false);
  if (acc.length < 3) return;
  const q = summarizeQuality(acc);
  printFindings(io, (m) => assessQuality(q, m.wifi.verdicts));
  io.print((m) => m.wifi.monitor.tip, "dim");
}

// ---------- qr ----------

function qrSvg(text: string): string {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const quiet = 4;
  let path = "";
  data.forEach((row, y) => row.forEach((on, x) => on && (path += `M${x + quiet} ${y + quiet}h1v1h-1z`)));
  const n = size + quiet * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

function qr(args: string[], io: IO) {
  const parsed = parseQrArgs(args);
  if (!parsed) return io.print((m) => m.wifi.qr.usage, "dim");
  const svg = qrSvg(wifiPayload(parsed.ssid, parsed.password, parsed.security, parsed.hidden));
  const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  io.node(() => {
    const l = () => t().wifi.qr;
    return (
      <div class="term-line">
        <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
          <img src={href} alt={l().alt(parsed.ssid)} class="size-[13.5em] max-w-full shrink-0 rounded-sm" />
          <div class="grid min-w-0 grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch] self-center">
            <span class="tone-dim">{l().network}</span>
            <span class="min-w-0 break-words text-foreground">{parsed.ssid}</span>
            <span class="tone-dim">{l().security}</span>
            <span>{parsed.security === "nopass" ? l().open : parsed.security}</span>
            <Show when={parsed.hidden}>
              <span class="tone-dim">{l().hidden}</span>
              <span>{l().yes}</span>
            </Show>
            <span class="tone-dim">{l().file}</span>
            <a class="underline" href={href} download={`wifi-${parsed.ssid.replace(/[^\w.-]+/g, "_")}.svg`}>
              {l().download}
            </a>
          </div>
        </div>
      </div>
    );
  });
  io.print((m) => m.wifi.qr.scan, "dim");
  io.print((m) => m.wifi.qr.local, "dim");
}

// ---------- pass ----------

function pass(args: string[], io: IO) {
  const length = parsePassLength(args[0]);
  if (length === null) return io.print((m) => m.wifi.pass.usage, "dim");
  const password = generatePassword(length);
  const bits = entropyBits(length);
  const strength = strengthOf(bits);
  io.kv([
    [(m) => m.wifi.pass.password, password],
    [(m) => m.wifi.pass.entropy, (m) => `${Math.round(bits)} bits · ${m.wifi.pass.strength[strength]}`, strength === "weak" ? "warn" : "ok"],
  ]);
  io.print((m) => m.wifi.pass.then(`wifi qr "${m.wifi.pass.example}" ${password}`), "dim");
}

// ---------- captive ----------

const REACH_URLS = [`https://${SPEED_HOST}/cdn-cgi/trace`, "https://1.1.1.1/cdn-cgi/trace"];

async function readsTrace(url: string, signal: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
    return res.ok && isTrace(await res.text());
  } catch (err) {
    if (describeError(err) === "cancelled") throw err;
    return false;
  }
}

async function captive(io: IO) {
  const task = io.task((m) => m.wifi.captive.checking);
  let results: boolean[];
  try {
    results = await Promise.all(REACH_URLS.map((u) => readsTrace(u, io.signal)));
  } catch {
    return task.fail(tNow().errors.cancelled);
  }
  const verdict = classifyReach(results);
  if (verdict === "online") task.done(tNow().wifi.captive.online, "ok");
  else task.fail(verdict === "partial" ? tNow().wifi.captive.partial : tNow().wifi.captive.offline);
  io.print((m) => m.wifi.captive.limit, "dim");
}
