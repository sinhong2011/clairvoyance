// The commands this terminal knows. Each prints through the IO it is handed;
// none touch the DOM. Words go in views, `(m) => m.…`, so printed output
// follows a language switch (see Content in terminal.tsx).

import type { Connection, WhoisResult } from "@clairvoyance/core";
import { parseLookupTarget } from "@clairvoyance/core";
import { For, type Accessor } from "solid-js";
import type { Appearance } from "./appearance";
import { runCheck, printHeaders, printTls, runPing, runShare, runUnshare, sharedReportIds } from "./edge-commands";
import { analyze, mark } from "./findings";
import { countryName, flag, formatBps } from "./format";
import { errorText, LOCALE_NAMES, LOCALES, locale, setLocale, t, tNow, toLocale, type Messages } from "./i18n";
import type { Detail } from "./i18n/en";
import { rich } from "./i18n/rich";
import { describeError, probeV4, probeV6, readBrowser, type BrowserInfo, type ProbeState } from "./probe";
import type { Command, IO } from "./terminal";
import { FAMILIES, swatch, type Family } from "./themes";

export type Session = {
  connection: Accessor<Connection | null>;
  v4: Accessor<ProbeState>;
  setV4: (s: ProbeState) => void;
  v6: Accessor<ProbeState>;
  setV6: (s: ProbeState) => void;
  browser: Accessor<BrowserInfo | null>;
  setBrowser: (b: BrowserInfo) => void;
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

  const [v4, v6] = await Promise.all([
    run("v4", probeV4, v4Task, session.setV4),
    run("v6", probeV6, v6Task, session.setV6),
  ]);
  if (io.signal.aborted) return;

  // The same inputs give the same findings in any language, so the list is
  // worked out again as it renders.
  const input = { connection: session.connection(), v4, v6, browser };
  if (!analyze(input).length) return;
  io.blank();
  io.print((m) => m.probe.findings, "dim");
  io.node(() => (
    <For each={analyze(input, t().findings)}>
      {(f) => (
        <div class={`term-line whitespace-pre-wrap break-words tone-${f.tone}`}>
          {mark(f.tone)} {f.text}
        </div>
      )}
    </For>
  ));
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
    io.kv(
      commands.map((c) => [
        c.name + (c.args ? ` ${c.args}` : ""),
        () => `${c.summary()}${c.aliases?.length ? `  (${c.aliases.join(", ")})` : ""}`,
        "dim",
      ]),
    );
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
      name: "lang",
      args: "[code]",
      summary: () => t().cmd.lang,
      aliases: ["language", "locale"],
      complete: () => [...LOCALES],
      run: (args, io) => runLang(args, io),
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
          ["share", (m) => m.about.share],
          [(m) => m.about.stack, (m) => m.about.stackWhat],
        ]);
      },
    },
  ];
  return commands;
}
