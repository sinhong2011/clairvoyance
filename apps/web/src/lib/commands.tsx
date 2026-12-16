// The commands this terminal knows. Each prints through the IO it is handed;
// none touch the DOM. Words go in views, `(m) => m.…`, so printed output
// follows a language switch (see Content in terminal.tsx).

import type { Connection, WhoisResult } from "@clairvoyance/core";
import { parseLookupTarget } from "@clairvoyance/core";
import { For, type Accessor } from "solid-js";
import type { Appearance } from "./appearance";
import { runCheck, printHeaders, printTls, runPing, runShare, runUnshare, sharedReportIds } from "./edge-commands";
import { assessDns, dnsLeakTest, publicResolverName, type DnsLeakResult } from "./dnsleak";
import { analyze, mark, type Finding } from "./findings";
import { assessFingerprint, collectFingerprint, formatId, type Fingerprint } from "./fingerprint";
import type { FontStore } from "./font-settings";
import { cleanFamily, describeSettings, findFont, FONTS, isFontInstalled, loadFontFaces, MAX_SIZE, MIN_SIZE } from "./fonts";
import { countryName, flag, formatBps } from "./format";
import { errorText, LOCALE_NAMES, LOCALES, locale, setLocale, t, tNow, toLocale, type Messages } from "./i18n";
import type { Detail } from "./i18n/en";
import { rich } from "./i18n/rich";
import { runInstall } from "./install-command";
import { runReach, runSpeed } from "./net-commands";
import { runFetch } from "./fetch-command";
import { runHackme, HACKME_SUBCOMMANDS } from "./hackme-command";
import { runWifi, WIFI_SUBCOMMANDS } from "./wifi-command";
import { runGping, runTrace } from "./world-commands";
import { describeError, probeV4, probeV6, readBrowser, type BrowserInfo, type Check, type ProbeState } from "./probe";
import type { Command, IO, Task, Tone } from "./terminal";
import { FAMILIES, swatch, type Family } from "./themes";
import { assessWebRTC, gatherCandidates, summarizeWebRTC, type IceCandidate, type WebRTCResult } from "./webrtc";

export type Session = {
  connection: Accessor<Connection | null>;
  v4: Accessor<ProbeState>;
  setV4: (s: ProbeState) => void;
  v6: Accessor<ProbeState>;
  setV6: (s: ProbeState) => void;
  browser: Accessor<BrowserInfo | null>;
  setBrowser: (b: BrowserInfo) => void;
  webrtc: Accessor<Check<WebRTCResult>>;
  setWebrtc: (s: Check<WebRTCResult>) => void;
  dns: Accessor<Check<DnsLeakResult>>;
  setDns: (s: Check<DnsLeakResult>) => void;
  fingerprint: Accessor<Check<Fingerprint>>;
  setFingerprint: (s: Check<Fingerprint>) => void;
  fonts: FontStore;
  openFontPicker: () => void;
  setTheme: (mode: "light" | "dark" | "system") => void;
  appearance: Appearance;
  openThemePicker: () => void;
  clear: () => void;
  history: () => string[];
};

export function printConnection(io: IO, c: Connection | null) {
  if (!c) {
    io.print((m) => m.whoami.none, "warn");
    return;
  }
  const loc = c.location;
  const place = [loc.city, loc.region, loc.country].filter(Boolean).join(", ");
  io.kv([
    [(m) => m.whoami.ip, (m) => (c.ip ? `${c.ip}${c.family ? `  (IPv${c.family})` : ""}` : m.whoami.unknown), "ok"],
    [(m) => m.whoami.location, (m) => `${flag(loc.country)} ${place || m.whoami.unknown}`.trim()],
    ...(loc.latitude !== null && loc.longitude !== null
      ? ([[(m: Messages) => m.whoami.coords, `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`]] as const)
      : []),
    [(m) => m.whoami.timezone, (m) => loc.timezone ?? m.whoami.unknown],
    [(m) => m.whoami.network, (m) => (c.network.asn ? `AS${c.network.asn}  ${c.network.organization ?? ""}`.trim() : m.whoami.unknown)],
    [(m) => m.whoami.edge, (m) => [c.edge.colo, c.edge.httpProtocol, c.edge.tlsVersion].filter(Boolean).join(" · ") || m.whoami.unknown, "info"],
    ...(c.tls?.keyExchange
      ? ([
          [
            (m: Messages) => m.whoami.keyExchange,
            (m: Messages) => `${c.tls.keyExchange}${c.tls.postQuantum ? `  ${m.whoami.postQuantum}` : ""}`,
            c.tls.postQuantum ? "ok" : undefined,
          ],
        ] as const)
      : []),
    ...(c.edge.deliveryRateBps
      ? ([[(m: Messages) => m.whoami.link, (m: Messages) => `~${formatBps(c.edge.deliveryRateBps!)}  ${m.whoami.linkNote}`]] as const)
      : []),
  ]);
}

async function whois(args: string[], io: IO) {
  const q = args.join(" ").trim();
  if (!q) return io.print((m) => m.whois.usage, "dim");
  const target = parseLookupTarget(q);
  if (!target) return io.print((m) => m.whois.invalid(q), "err");
  const label = target.kind === "asn" ? `AS${target.value}` : String(target.value);
  const task = io.task((m) => (
    <>
      rdap <span class="tone-dim">{m.whois.querying}</span> {label}
    </>
  ));
  const started = performance.now();
  try {
    const res = await fetch(`/api/whois?q=${encodeURIComponent(q)}`, { signal: io.signal });
    const body = (await res.json().catch(() => ({}))) as Partial<WhoisResult> & { error?: string; detail?: string };
    if (!res.ok) {
      const why = body.detail ?? body.error ?? `HTTP ${res.status}`;
      task.fail((m) => (res.status === 429 ? m.errors.rateLimited : why));
      return;
    }
    const result = body as WhoisResult;
    task.done(`${new URL(result.source).host} · ${Math.round(performance.now() - started)}ms`);
    io.print(() => <span class="font-semibold text-foreground">{result.title}</span>);
    if (result.rows.length) io.kv(result.rows.map((r) => [r.label, r.value] as const));
  } catch (err) {
    const code = io.signal.aborted ? "cancelled" : describeError(err);
    task.fail((m) => errorText(code, m));
  }
}

async function probe(session: Session, io: IO) {
  const v4Task = io.task((m) => (
    <>
      ipv4 <span class="tone-dim">{m.probe.via} 1.0.0.1</span>
    </>
  ));
  const v6Task = io.task((m) => (
    <>
      ipv6 <span class="tone-dim">{m.probe.via} 2606:4700:4700::1111</span>
    </>
  ));
  const browserTask = io.task((m) => (
    <>
      {m.probe.browser} <span class="tone-dim">{m.probe.browserWhat}</span>
    </>
  ));
  const rtcTask = io.task((m) => (
    <>
      webrtc <span class="tone-dim">{m.privacy.webrtcWhat}</span>
    </>
  ));

  session.setV4({ status: "running" });
  session.setV6({ status: "running" });

  const run = async (
    family: "v4" | "v6",
    fn: (s: AbortSignal) => ReturnType<typeof probeV4>,
    task: ReturnType<IO["task"]>,
    set: (s: ProbeState) => void,
  ): Promise<ProbeState> => {
    try {
      const trace = await fn(io.signal);
      const where = [`${flag(trace.loc)} ${trace.loc ?? "?"}`, trace.colo, `${trace.ms}ms`].join(" · ");
      task.done(() => (
        <>
          <span class="tone-ok">{trace.ip}</span>
          <span class="tone-dim">
            {"  "}
            {where}
          </span>
        </>
      ));
      const state: ProbeState = { status: "ok", trace };
      set(state);
      return state;
    } catch (err) {
      const error = describeError(err);
      task.fail((m) => (family === "v6" && error === "unreachable" ? m.errors.noIpv6Route : errorText(error, m)));
      const state: ProbeState = { status: "fail", error };
      set(state);
      return state;
    }
  };

  const browser = readBrowser();
  session.setBrowser(browser);
  browserTask.done(`${browser.timezone ?? "?"} · ${browser.languages.slice(0, 3).join(", ") || "?"}`);

  const [v4, v6, rtc] = await Promise.all([
    run("v4", probeV4, v4Task, session.setV4),
    run("v6", probeV6, v6Task, session.setV6),
    runWebRTC(session, io, rtcTask),
  ]);
  if (io.signal.aborted) return;

  // The same inputs give the same findings in any language, so the list is
  // worked out again as it renders.
  const input = { connection: session.connection(), v4, v6, browser };
  const known = knownAddresses(session, v4, v6);
  printFindings(io, (m) => [...analyze(input, m.findings), ...(rtc ? assessWebRTC(rtc, known, m.privacy.verdicts) : [])]);
}

// ---------- shared ----------

/** A findings block, worked out again as it renders so it follows a language switch. */
export function printFindings(io: IO, findings: (m: Messages) => Finding[]) {
  if (!findings(tNow()).length) return;
  io.blank();
  io.print((m) => m.probe.findings, "dim");
  io.node(() => (
    <For each={findings(t())}>
      {(f) => (
        <div class={`term-line whitespace-pre-wrap break-words tone-${f.tone}`}>
          {mark(f.tone)} {f.text}
        </div>
      )}
    </For>
  ));
}

/** Addresses sites already see: the page's own, and where each IP family leaves from. */
function knownAddresses(session: Session, v4 = session.v4(), v6 = session.v6()): string[] {
  return [session.connection()?.ip, v4.status === "ok" ? v4.trace.ip : null, v6.status === "ok" ? v6.trace.ip : null].filter(
    (ip): ip is string => !!ip,
  );
}

type Cell = string | ((m: Messages) => string);

/**
 * Columns sized to their widest cell: a grid rather than padded text, so CJK
 * headers line up, and it scrolls sideways on a narrow screen instead of wrapping.
 */
function table(io: IO, head: Cell[], rows: Cell[][], tones: Array<Tone | undefined> = []) {
  const cell = (c: Cell, m: Messages) => (typeof c === "function" ? c(m) : c);
  io.node(() => (
    <div class="term-line overflow-x-auto">
      <div class="grid w-max gap-x-[2ch]" style={{ "grid-template-columns": `repeat(${head.length}, max-content)` }}>
        <For each={head}>{(h) => <span class="tone-dim">{cell(h, t())}</span>}</For>
        <For each={rows}>
          {(row, i) => <For each={row}>{(c) => <span class={tones[i()] ? `tone-${tones[i()]}` : undefined}>{cell(c, t())}</span>}</For>}
        </For>
      </div>
    </div>
  ));
}

// ---------- privacy: webrtc ----------

async function runWebRTC(session: Session, io: IO, task: Task): Promise<WebRTCResult | null> {
  session.setWebrtc({ status: "running" });
  try {
    const result = await gatherCandidates(io.signal);
    session.setWebrtc({ status: "ok", value: result });
    if (!result.supported) task.done((m) => m.privacy.off, "ok");
    else {
      const s = summarizeWebRTC(result, knownAddresses(session));
      task.done(
        (m) =>
          `${s.leaked.length ? m.privacy.reveals(s.leaked.join(", ")) : s.publicSeen.length ? `${s.publicSeen.join(", ")} · ${m.privacy.noLeak}` : m.privacy.noPublic(result.candidates.length)} · ${result.ms}ms`,
        s.leaked.length || s.lan.length ? "warn" : "dim",
      );
    }
    return result;
  } catch (err) {
    const code = io.signal.aborted ? "cancelled" : describeError(err);
    session.setWebrtc({ status: "fail", error: code });
    task.fail((m) => errorText(code, m));
    return null;
  }
}

async function webrtc(session: Session, io: IO) {
  const task = io.task((m) => (
    <>
      webrtc <span class="tone-dim">{m.privacy.webrtcGather}</span>
    </>
  ));
  const result = await runWebRTC(session, io, task);
  if (!result || io.signal.aborted) return;
  const known = new Set(knownAddresses(session).map((a) => a.toLowerCase()));
  const note = (c: IceCandidate): Cell => (m) =>
    c.mdns ? m.privacy.noteMdns : known.has(c.address.toLowerCase()) ? m.privacy.noteVisible : c.type === "host" ? m.privacy.noteHost : m.privacy.noteStun;
  if (result.candidates.length) {
    table(
      io,
      [(m) => m.privacy.colType, (m) => m.privacy.colProto, (m) => m.privacy.colAddress, (m) => m.privacy.colNote],
      result.candidates.map((c) => [c.type, c.protocol, c.address, note(c)]),
      result.candidates.map((c) => (c.mdns || known.has(c.address.toLowerCase()) ? "dim" : "warn")),
    );
  }
  const k = knownAddresses(session);
  printFindings(io, (m) => assessWebRTC(result, k, m.privacy.verdicts));
}

// ---------- privacy: dns ----------

async function runDns(session: Session, io: IO, task: Task): Promise<DnsLeakResult | null> {
  session.setDns({ status: "running" });
  try {
    const result = await dnsLeakTest(io.signal);
    session.setDns({ status: "ok", value: result });
    const countries = [...new Set(result.resolvers.map((r) => r.country).filter(Boolean))];
    task.done(
      (m) =>
        `${m.privacy.resolvers(result.resolvers.length)}${countries.length ? ` · ${countries.map((c) => `${flag(c)} ${c}`).join(" ")}` : ""} · ${result.ms}ms`,
    );
    return result;
  } catch (err) {
    const code = io.signal.aborted ? "cancelled" : describeError(err);
    session.setDns({ status: "fail", error: code });
    task.fail((m) => (code === "unreachable" ? m.privacy.servicesDown : errorText(code, m)));
    return null;
  }
}

async function dns(session: Session, io: IO) {
  const task = io.task((m) => (
    <>
      dns <span class="tone-dim">{m.privacy.dnsWhat}</span>
    </>
  ));
  const result = await runDns(session, io, task);
  if (!result || io.signal.aborted) return;
  table(
    io,
    [(m) => m.privacy.colResolver, (m) => m.privacy.colWhere, (m) => m.privacy.colOperator],
    result.resolvers.map((r) => [
      r.ip,
      r.country ? `${flag(r.country)} ${[r.city, r.country].filter(Boolean).join(", ")}` : "—",
      [r.isp ?? "—", publicResolverName(r.isp) ? `(${publicResolverName(r.isp)})` : ""].join(" ").trim(),
    ]),
  );
  const connection = session.connection();
  printFindings(io, (m) => assessDns(result, connection, m.privacy.verdicts, m.findings.and));
  io.blank();
  io.print((m) => m.privacy.dnsNote, "dim");
}

// ---------- privacy: fingerprint ----------

/** Computes the fingerprint once per page; later calls reuse it. */
export async function computeFingerprint(session: Session): Promise<Fingerprint | null> {
  const current = session.fingerprint();
  if (current.status === "ok") return current.value;
  session.setFingerprint({ status: "running" });
  try {
    const value = await collectFingerprint();
    session.setFingerprint({ status: "ok", value });
    return value;
  } catch (err) {
    session.setFingerprint({ status: "fail", error: describeError(err) });
    return null;
  }
}

async function fingerprint(session: Session, io: IO) {
  const task = io.task((m) => (
    <>
      fingerprint <span class="tone-dim">{m.privacy.fpWhat}</span>
    </>
  ));
  const fp = await computeFingerprint(session);
  if (!fp) return task.fail((m) => m.privacy.fpFailed);
  task.done((m) => m.privacy.fpDone(fp.parts.length, fp.ms));
  io.kv([
    [(m) => m.privacy.id, () => <span class="tone-accent font-semibold tracking-wide">{formatId(fp.id)}</span>],
    ...fp.parts.map(
      (p) =>
        [
          (m: Messages) => (m.privacy.parts as Record<string, string>)[p.id] ?? p.label,
          (m: Messages) => (p.id === "canvas" && fp.canvasNoise ? `${p.value}  ${m.privacy.noisy}` : p.value),
        ] as const,
    ),
  ]);
  printFindings(io, (m) => assessFingerprint(fp, m.privacy.verdicts));
}

// ---------- privacy: all three ----------

async function privacy(session: Session, io: IO) {
  const rtcTask = io.task((m) => (
    <>
      webrtc <span class="tone-dim">{m.privacy.webrtcWhat}</span>
    </>
  ));
  const dnsTask = io.task((m) => (
    <>
      dns <span class="tone-dim">{m.privacy.dnsShort}</span>
    </>
  ));
  const fpTask = io.task((m) => (
    <>
      fingerprint <span class="tone-dim">{m.privacy.fpShort}</span>
    </>
  ));
  const [rtc, dnsResult, fp] = await Promise.all([
    runWebRTC(session, io, rtcTask),
    runDns(session, io, dnsTask),
    computeFingerprint(session).then((fp) => {
      if (fp) fpTask.done(() => <span class="tone-accent">{formatId(fp.id)}</span>);
      else fpTask.fail((m) => m.privacy.fpFailed);
      return fp;
    }),
  ]);
  if (io.signal.aborted) return;
  const known = knownAddresses(session);
  const connection = session.connection();
  printFindings(io, (m) => [
    ...(rtc ? assessWebRTC(rtc, known, m.privacy.verdicts) : []),
    ...(dnsResult ? assessDns(dnsResult, connection, m.privacy.verdicts, m.findings.and) : []),
    ...(fp ? assessFingerprint(fp, m.privacy.verdicts).filter((f) => f.tone !== "info") : []),
  ]);
  io.blank();
  io.print((m) => <span>{rich(m.privacy.details)}</span>, "dim");
}

// ---------- font ----------

const FONT_SAMPLE = "0O il1 {} => != <= ->";

function listFonts(session: Session, io: IO) {
  const s = session.fonts.chosen();
  loadFontFaces();
  io.node(() => (
    <div class="term-line overflow-x-auto">
      <div class="grid w-max grid-cols-[max-content_max-content_max-content_max-content] items-baseline gap-x-[2ch]">
        <For each={FONTS}>
          {(f) => (
            <>
              <span class={f.id === s.font ? "tone-ok" : "tone-dim"}>{f.id === s.font ? "●" : " "}</span>
              <span class={f.id === s.font ? "text-foreground" : undefined}>{f.id}</span>
              <span style={{ "font-family": `${f.family}, monospace` }}>{f.name}</span>
              <span class="tone-dim" style={{ "font-family": `${f.family}, monospace`, "font-variant-ligatures": f.ligatures ? "normal" : "none" }}>
                {FONT_SAMPLE}
              </span>
            </>
          )}
        </For>
      </div>
    </div>
  ));
  io.blank();
  io.kv([[(m) => m.font.current, describeSettings(s), "ok"]]);
  io.print((m) => m.font.hint(MIN_SIZE, MAX_SIZE), "dim");
}

function runFont(session: Session, args: string[], io: IO) {
  const [sub = "", ...rest] = args;
  const fonts = session.fonts;
  const word = sub.toLowerCase();
  if (!sub) return listFonts(session, io);
  if (word === "pick") return session.openFontPicker();
  if (word === "reset") {
    const s = fonts.reset();
    return io.print((m) => m.font.set(describeSettings(s)), "ok");
  }
  if (word === "size") {
    const raw = rest[0]?.replace(/px$/i, "");
    const cur = fonts.chosen().size;
    const n = raw === "+" ? cur + 1 : raw === "-" ? cur - 1 : Number(raw);
    if (!raw || !Number.isFinite(n)) return io.print((m) => m.font.sizeUsage(MIN_SIZE, MAX_SIZE, cur), "dim");
    const s = fonts.set({ size: n });
    return io.print((m) => m.font.size(s.size), "ok");
  }
  if (word === "ligatures" || word === "liga") {
    const v = rest[0]?.toLowerCase();
    const on = v === "on" || v === "true" || v === "1" ? true : v === "off" || v === "false" || v === "0" ? false : !fonts.chosen().ligatures;
    const s = fonts.set({ ligatures: on });
    const f = findFont(s.font);
    return io.print((m) => `${m.font.ligatures(on)}${on && f && !f.ligatures ? m.font.noLigatures(f.name) : ""}`, "ok");
  }
  const query = args.join(" ").trim();
  const q = query.toLowerCase().replace(/[\s_]+/g, "-");
  // Exact ids and names always mean a built-in font; a prefix only when it is one word.
  const known =
    FONTS.find((f) => f.id === q || f.name.toLowerCase().replace(/\s+/g, "-") === q) ??
    (query.includes(" ") ? undefined : FONTS.find((f) => f.id.startsWith(q)));
  if (known) {
    fonts.set({ font: known.id });
    return io.print((m) => m.font.set(known.name), "ok");
  }
  // Anything else is the name of a font installed on this device.
  const name = cleanFamily(query);
  if (!name) return io.print((m) => m.font.notAName(query), "err");
  if (!isFontInstalled(name)) return io.print((m) => m.font.notInstalled(name), "err");
  fonts.set({ font: "custom", custom: name });
  io.print((m) => m.font.setLocal(name), "ok");
}


/** What you type for a family: its id ("tokyo-night"). */
const themeSlug = (f: Family) => f.id;

function findTheme(query: string): Family | undefined {
  const q = query.toLowerCase().replace(/[\s_]+/g, "-");
  const norm = (s: string) => s.toLowerCase().replace(/[\s_]+/g, "-").replace(/é/g, "e");
  return (
    FAMILIES.find((f) => f.id === q || norm(f.name) === norm(q)) ??
    FAMILIES.find((f) => f.variants.some((v) => v.id === q || norm(v.name) === norm(q))) ??
    FAMILIES.find((f) => f.id.startsWith(q))
  );
}

function runTheme(session: Session, args: string[], io: IO) {
  const arg = args.join(" ").trim();
  if (arg === "light" || arg === "dark" || arg === "system") {
    session.setTheme(arg);
    const f = session.appearance.current();
    const only = f.variants.length === 1 ? f.variants[0]!.dark : null;
    io.print((m) => `${m.theme.mode(arg)}${only === null ? "" : m.theme.onlyVariant(f.name, only)}`, "ok");
    return;
  }
  if (arg === "pick") {
    session.openThemePicker();
    return;
  }
  if (arg) {
    const family = findTheme(arg);
    if (!family) return io.print((m) => m.theme.unknown(arg), "err");
    session.appearance.setFamily(family.id);
    io.print((m) => m.theme.set(family.name), "ok");
    return;
  }
  const current = session.appearance.chosen();
  const width = Math.max(...FAMILIES.map((f) => f.id.length)) + 2;
  io.node(() => (
    <div class="term-line">
      <For each={FAMILIES}>
        {(f) => {
          const dots = swatch(f);
          return (
            <div class="flex items-center gap-2 whitespace-pre">
              <span class={f.id === current ? "tone-ok" : "tone-dim"}>{f.id === current ? "●" : " "}</span>
              <span class={f.id === current ? "text-foreground" : undefined}>{f.id.padEnd(width)}</span>
              <span class="inline-flex w-[7.5rem] shrink-0 gap-px" aria-hidden="true">
                <For each={dots}>{(c) => <span class="h-3 w-3.5" style={{ background: c }} />}</For>
              </span>
              <span class="truncate tone-dim">
                {f.name} ·{" "}
                {f.variants.length === 0
                  ? `${t().themes.light}/${t().themes.dark}`
                  : f.variants.map((v) => (v.dark ? t().themes.dark : t().themes.light)).join("/")}
              </span>
            </div>
          );
        }}
      </For>
    </div>
  ));
  io.blank();
  io.print((m) => m.theme.hint, "dim");
}

function runLang(args: string[], io: IO) {
  const arg = args.join(" ").trim();
  if (arg) {
    const next = toLocale(arg);
    if (!next) return io.print((m) => m.lang.unknown(arg), "err");
    setLocale(next);
    io.print((m) => m.lang.set(LOCALE_NAMES[next].native), "ok");
    return;
  }
  const current = locale();
  io.kv(
    LOCALES.map((l) => [
      `${l === current ? "●" : " "} ${l}`,
      `${LOCALE_NAMES[l].native}${LOCALE_NAMES[l].native === LOCALE_NAMES[l].english ? "" : `  ${LOCALE_NAMES[l].english}`}`,
      l === current ? "ok" : undefined,
    ]),
  );
  io.blank();
  io.print((m) => m.lang.hint, "dim");
}

// ---------- help ----------

const detailOf = (m: Messages, name: string): Detail | undefined => (m.detail as Record<string, Detail>)[name];

function runHelp(commands: Command[], args: string[], io: IO) {
  const name = args[0]?.toLowerCase();
  if (!name) {
    io.node(() => (
      <div class="term-line grid grid-cols-1 sm:grid-cols-[max-content_minmax(0,1fr)] sm:gap-x-[3ch]">
        <For each={commands}>
          {(c) => (
            <>
              <span class="whitespace-pre-wrap sm:whitespace-pre">
                <span class="text-foreground">{c.name}</span>
                {c.args ? <span class="tone-dim">{` ${c.args}`}</span> : null}
              </span>
              <span class="tone-dim min-w-0 pb-1.5 ps-3 whitespace-pre-wrap wrap-anywhere sm:pb-0 sm:ps-0">
                {c.summary()}
                {c.aliases?.length ? `  (${c.aliases.join(", ")})` : ""}
              </span>
            </>
          )}
        </For>
      </div>
    ));
    io.blank();
    io.print((m) => m.help.keys, "dim");
    io.print((m) => <span>{rich(m.help.more)}</span>, "dim");
    return;
  }
  const cmd = commands.find((c) => c.name === name || c.aliases?.includes(name));
  const detail = cmd && detailOf(tNow(), cmd.name);
  if (!cmd || !detail) return io.print((m) => m.help.unknown(name), "err");

  io.print(() => (
    <span>
      <span class="font-semibold text-foreground">{cmd.name}</span>
      {cmd.args ? <span class="tone-info"> {cmd.args}</span> : null}
      <span class="tone-dim">{"  "}— {cmd.summary()}</span>
    </span>
  ));
  io.print((m) => detailOf(m, cmd.name)!.about);
  if (cmd.aliases?.length) io.kv([[(m) => m.help.aliases, cmd.aliases.join(", "), "dim"]]);
  io.blank();
  io.print((m) => m.help.examples, "dim");
  // Every language has the same number of examples and notes (a test checks).
  io.kv(
    detail.examples.map((_, i) => [
      (m: Messages) => <span class="text-foreground">{detailOf(m, cmd.name)!.examples[i]![0]}</span>,
      (m: Messages) => detailOf(m, cmd.name)!.examples[i]![1],
      "dim",
    ]),
  );
  for (const [i] of (detail.notes ?? []).entries()) {
    if (i === 0) io.blank();
    io.print((m) => `· ${detailOf(m, cmd.name)!.notes![i]}`, "dim");
  }
}

// ---------- tour ----------

type TourStep = keyof Messages["tour"]["steps"];

const TOUR: Array<{ step: TourStep; run?: string }> = [
  { step: "welcome" },
  { step: "whoami", run: "whoami" },
  { step: "probe", run: "probe" },
  { step: "check", run: "check example.com" },
  { step: "ping", run: "ping 10" },
  { step: "tls", run: "tls" },
  { step: "headers", run: "headers" },
  { step: "privacy", run: "privacy" },
  { step: "finish" },
];

async function runTour(io: IO) {
  for (const [i, { step, run }] of TOUR.entries()) {
    if (i > 0) io.blank();
    io.node(() => (
      <div class="term-line border-s-2 border-border ps-3 whitespace-pre-wrap break-words">
        <div class="tone-info font-semibold">{t().tour.step(i + 1, TOUR.length, t().tour.steps[step].title)}</div>
        <div>{rich(t().tour.steps[step].body)}</div>
      </div>
    ));
    if (run) {
      await io.exec(run);
      if (io.signal.aborted) return;
    }
    if (i === TOUR.length - 1) return;
    if ((await io.waitKey()) === "quit") {
      if (!io.signal.aborted) io.print((m) => <span>{rich(m.tour.ended)}</span>, "dim");
      return;
    }
  }
}

// ---------- the table ----------

export function createCommands(session: Session): Command[] {
  const commands: Command[] = [
    {
      name: "help",
      args: "[command]",
      summary: () => t().cmd.help,
      aliases: ["?", "man"],
      complete: () => commands.map((c) => c.name),
      run: (args, io) => runHelp(commands, args, io),
    },
    {
      name: "tour",
      summary: () => t().cmd.tour,
      aliases: ["tutorial", "guide"],
      run: (_args, io) => runTour(io),
    },
    {
      name: "whoami",
      summary: () => t().cmd.whoami,
      aliases: ["ip"],
      run: (_args, io) => printConnection(io, session.connection()),
    },
    {
      name: "fetch",
      args: "[--no-ip] [--copy]",
      summary: () => t().cmd.fetch,
      aliases: ["neofetch", "fastfetch"],
      complete: () => ["--no-ip", "--copy"],
      run: (args, io) => runFetch(session, args, io),
    },
    {
      name: "probe",
      summary: () => t().cmd.probe,
      aliases: ["leak"],
      run: (_args, io) => probe(session, io),
    },
    {
      name: "whois",
      args: "<ip|asn|domain>",
      summary: () => t().cmd.whois,
      aliases: ["rdap"],
      run: (args, io) => whois(args, io),
    },
    {
      name: "privacy",
      summary: () => t().cmd.privacy,
      aliases: ["audit"],
      run: (_args, io) => privacy(session, io),
    },
    {
      name: "webrtc",
      summary: () => t().cmd.webrtc,
      aliases: ["rtc"],
      run: (_args, io) => webrtc(session, io),
    },
    {
      name: "dns",
      summary: () => t().cmd.dns,
      aliases: ["dnsleak"],
      run: (_args, io) => dns(session, io),
    },
    {
      name: "fingerprint",
      summary: () => t().cmd.fingerprint,
      aliases: ["fp"],
      run: (_args, io) => fingerprint(session, io),
    },
    {
      name: "check",
      args: "<url|host>",
      summary: () => t().cmd.check,
      aliases: ["down", "isup"],
      run: (args, io) => runCheck(args, io),
    },
    {
      name: "ping",
      args: "[count]",
      summary: () => t().cmd.ping,
      run: (args, io) => runPing(args, io),
    },
    {
      name: "speed",
      args: "[quick]",
      summary: () => t().cmd.speed,
      aliases: ["speedtest"],
      complete: () => ["quick"],
      run: (args, io) => runSpeed(args, io),
    },
    {
      name: "hackme",
      args: "[--no-ip | ports [ip]]",
      summary: () => t().cmd.hackme,
      aliases: ["recon", "audit"],
      complete: () => HACKME_SUBCOMMANDS,
      run: (args, io) => runHackme(session, args, io),
    },
    {
      name: "wifi",
      args: "[speed|monitor|qr|…]",
      summary: () => t().cmd.wifi,
      aliases: ["wlan"],
      complete: () => WIFI_SUBCOMMANDS,
      run: (args, io) => runWifi(args, io),
    },
    {
      name: "reach",
      summary: () => t().cmd.reach,
      aliases: ["sites"],
      run: (_args, io) => runReach(io),
    },
    {
      name: "gping",
      args: "[host] [from <place>]",
      summary: () => t().cmd.gping,
      aliases: ["globalping"],
      run: (args, io) => runGping(session, args, io),
    },
    {
      name: "trace",
      args: "[host] [from <place>]",
      summary: () => t().cmd.trace,
      aliases: ["mtr", "traceroute"],
      run: (args, io) => runTrace(session, args, io),
    },
    {
      name: "tls",
      summary: () => t().cmd.tls,
      aliases: ["pq"],
      run: (_args, io) => printTls(io, session.connection()),
    },
    {
      name: "headers",
      summary: () => t().cmd.headers,
      aliases: ["proxy"],
      run: (_args, io) => printHeaders(io, session.connection()),
    },
    {
      name: "share",
      args: "[1d|7d|30d]",
      summary: () => t().cmd.share,
      complete: () => ["1d", "7d", "30d"],
      run: (args, io) => runShare(session, args, io),
    },
    {
      name: "unshare",
      args: "[id]",
      summary: () => t().cmd.unshare,
      complete: () => sharedReportIds(),
      run: (args, io) => runUnshare(args, io),
    },
    {
      name: "country",
      summary: () => t().cmd.country,
      run: (_args, io) => {
        const code = session.connection()?.location.country;
        if (!code) return io.print((m) => m.misc.unknown, "warn");
        io.print(() => `${flag(code)} ${countryName(code, locale())} (${code})`);
      },
    },
    {
      name: "curl",
      summary: () => t().cmd.curl,
      run: (_args, io) => {
        const origin = location.origin;
        io.kv([
          [(m) => m.misc.plain, `curl ${origin}/ip`],
          [(m) => m.misc.json, `curl ${origin}/api/ip`],
        ]);
      },
    },
    {
      name: "copy",
      summary: () => t().cmd.copy,
      run: async (_args, io) => {
        const ip = session.connection()?.ip;
        if (!ip) return io.print((m) => m.misc.nothingToCopy, "warn");
        await navigator.clipboard.writeText(ip);
        io.print((m) => m.misc.copied(ip), "ok");
      },
    },
    {
      name: "theme",
      args: "[name|light|dark|system]",
      summary: () => t().cmd.theme,
      complete: () => [...FAMILIES.map(themeSlug), "light", "dark", "system", "pick"],
      run: (args, io) => runTheme(session, args, io),
    },
    {
      name: "font",
      args: "[name|size|ligatures|pick]",
      summary: () => t().cmd.font,
      complete: () => [...FONTS.map((f) => f.id), "size", "ligatures", "pick", "reset"],
      run: (args, io) => runFont(session, args, io),
    },
    {
      name: "lang",
      args: "[code]",
      summary: () => t().cmd.lang,
      aliases: ["language", "locale"],
      complete: () => [...LOCALES],
      run: (args, io) => runLang(args, io),
    },
    {
      name: "install",
      summary: () => t().cmd.install,
      aliases: ["app"],
      run: (_args, io) => runInstall(io),
    },
    {
      name: "history",
      summary: () => t().cmd.history,
      run: (_args, io) => {
        const h = session.history();
        h.forEach((cmd, i) => io.print(`${String(i + 1).padStart(4)}  ${cmd}`));
      },
    },
    {
      name: "clear",
      summary: () => t().cmd.clear,
      aliases: ["cls"],
      run: () => session.clear(),
    },
    {
      name: "about",
      summary: () => t().cmd.about,
      run: (_args, io) => {
        io.print((m) => m.about.title);
        io.kv([
          [(m) => m.about.you, (m) => m.about.youWhat],
          ["ipv4/ipv6", (m) => m.about.probes],
          ["whois", (m) => m.about.whois],
          ["check", (m) => m.about.check],
          ["ping", (m) => m.about.ping],
          ["speed", (m) => m.about.speed],
          ["reach", (m) => m.about.reach],
          ["hackme", (m) => m.about.hackme],
          ["wifi", (m) => m.about.wifi],
          ["gping", (m) => m.about.gping],
          ["trace", (m) => m.about.trace],
          ["share", (m) => m.about.share],
          ["webrtc", (m) => m.about.webrtc],
          ["dns", (m) => m.about.dns],
          ["fingerprint", (m) => m.about.fingerprint],
          [(m) => m.about.fonts, (m) => m.about.fontsWhat],
          [(m) => m.about.stack, (m) => m.about.stackWhat],
        ]);
      },
    },
  ];
  return commands;
}
