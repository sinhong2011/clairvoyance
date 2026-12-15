// The commands this terminal knows. Each prints through the IO it is handed;
// none touch the DOM.

import type { Connection, WhoisResult } from "@clairvoyance/core";
import { parseLookupTarget } from "@clairvoyance/core";
import { For, type Accessor } from "solid-js";
import type { Appearance } from "./appearance";
import { analyze } from "./findings";
import { countryName, flag } from "./format";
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

const place = (c: Connection) =>
  [c.location.city, c.location.region, c.location.country].filter(Boolean).join(", ") || "unknown";

export function printConnection(io: IO, c: Connection | null) {
  if (!c) {
    io.print("no connection details: this page was not served by the edge", "warn");
    return;
  }
  const loc = c.location;
  io.kv([
    ["ip", c.ip ? `${c.ip}${c.family ? `  (IPv${c.family})` : ""}` : "unknown", "ok"],
    ["location", `${flag(loc.country)} ${place(c)}`.trim()],
    ...(loc.latitude !== null && loc.longitude !== null
      ? ([["coords", `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`]] as const)
      : []),
    ["timezone", loc.timezone ?? "unknown"],
    ["network", c.network.asn ? `AS${c.network.asn}  ${c.network.organization ?? ""}`.trim() : "unknown"],
    [
      "edge",
      [c.edge.colo, c.edge.httpProtocol, c.edge.tlsVersion].filter(Boolean).join(" · ") || "unknown",
      "info",
    ],
  ]);
}

async function whois(args: string[], io: IO) {
  const q = args.join(" ").trim();
  if (!q) {
    io.print("usage: whois <ip|asn|domain>     e.g. whois 1.1.1.1 · whois AS13335 · whois example.com", "dim");
    return;
  }
  const target = parseLookupTarget(q);
  if (!target) {
    io.print(`whois: "${q}" is not an IP address, an AS number or a domain name`, "err");
    return;
  }
  const label = target.kind === "asn" ? `AS${target.value}` : String(target.value);
  const task = io.task(() => (
    <>
      rdap <span class="tone-dim">querying</span> {label}
    </>
  ));
  const started = performance.now();
  try {
    const res = await fetch(`/api/whois?q=${encodeURIComponent(q)}`, { signal: io.signal });
    const body = (await res.json().catch(() => ({}))) as Partial<WhoisResult> & { error?: string; detail?: string };
    if (!res.ok) {
      task.fail(body.detail ?? body.error ?? `HTTP ${res.status}`);
      return;
    }
    const result = body as WhoisResult;
    task.done(`${new URL(result.source).host} · ${Math.round(performance.now() - started)}ms`);
    io.print(() => <span class="font-semibold text-foreground">{result.title}</span>);
    if (result.rows.length) io.kv(result.rows.map((r) => [r.label, r.value] as const));
  } catch (err) {
    if (io.signal.aborted) task.fail("cancelled");
    else task.fail(describeError(err));
  }
}

async function probe(session: Session, io: IO) {
  const v4Task = io.task(() => (
    <>
      ipv4 <span class="tone-dim">via 1.0.0.1</span>
    </>
  ));
  const v6Task = io.task(() => (
    <>
      ipv6 <span class="tone-dim">via 2606:4700:4700::1111</span>
    </>
  ));
  const browserTask = io.task(() => (
    <>
      browser <span class="tone-dim">time zone, languages, privacy signals</span>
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
      task.fail(family === "v6" && error === "unreachable" ? "no IPv6 route" : error);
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

  const findings = analyze({ connection: session.connection(), v4, v6, browser });
  if (!findings.length) return;
  io.blank();
  io.print("findings", "dim");
  for (const f of findings) {
    const mark = f.tone === "ok" ? "✓" : f.tone === "warn" ? "!" : "·";
    io.print(`${mark} ${f.text}`, f.tone);
  }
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
    const note = f.variants.length === 1 ? `  (${f.name} has only a ${f.variants[0]!.dark ? "dark" : "light"} variant)` : "";
    io.print(`mode: ${arg}${note}`, "ok");
    return;
  }
  if (arg === "pick") {
    session.openThemePicker();
    return;
  }
  if (arg) {
    const family = findTheme(arg);
    if (!family) {
      io.print(`theme: no theme called "${arg}". Run theme to list them.`, "err");
      return;
    }
    session.appearance.setFamily(family.id);
    io.print(`theme: ${family.name}`, "ok");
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
                {f.name} · {f.variants.length === 0 ? "light/dark" : f.variants.map((v) => (v.dark ? "dark" : "light")).join("/")}
              </span>
            </div>
          );
        }}
      </For>
    </div>
  ));
  io.blank();
  io.print("theme <name> to switch · theme pick for a live preview · theme light|dark|system for the mode", "dim");
}

export function createCommands(session: Session): Command[] {
  const commands: Command[] = [
    {
      name: "help",
      summary: "list commands and shortcuts",
      aliases: ["?"],
      run: (_args, io) => {
        io.kv(
          commands.map((c) => [
            c.name + (c.args ? ` ${c.args}` : ""),
            `${c.summary}${c.aliases?.length ? `  (${c.aliases.join(", ")})` : ""}`,
            "dim",
          ]),
        );
        io.blank();
        io.print("⌘K / Ctrl+K palette · ↑↓ history · Tab complete · Ctrl+C cancel · Ctrl+L clear", "dim");
      },
    },
    {
      name: "whoami",
      summary: "your IP, location, network and edge, as Cloudflare sees them",
      aliases: ["ip"],
      run: (_args, io) => printConnection(io, session.connection()),
    },
    {
      name: "probe",
      summary: "test IPv4 and IPv6 separately, compare with what the browser says",
      aliases: ["leak"],
      run: (_args, io) => probe(session, io),
    },
    {
      name: "whois",
      args: "<ip|asn|domain>",
      summary: "registry record over RDAP",
      aliases: ["rdap"],
      run: (args, io) => whois(args, io),
    },
    {
      name: "country",
      summary: "the country your IP is placed in, by name",
      run: (_args, io) => {
        const code = session.connection()?.location.country;
        io.print(code ? `${flag(code)} ${countryName(code)} (${code})` : "unknown", code ? undefined : "warn");
      },
    },
    {
      name: "curl",
      summary: "get your IP from a shell",
      run: (_args, io) => {
        const origin = location.origin;
        io.kv([
          ["plain", `curl ${origin}/ip`],
          ["json", `curl ${origin}/api/ip`],
        ]);
      },
    },
    {
      name: "copy",
      summary: "copy your IP to the clipboard",
      run: async (_args, io) => {
        const ip = session.connection()?.ip;
        if (!ip) return io.print("nothing to copy", "warn");
        await navigator.clipboard.writeText(ip);
        io.print(`copied ${ip}`, "ok");
      },
    },
    {
      name: "theme",
      args: "[name|light|dark|system]",
      summary: "editor colour themes: list, pick one, or set light/dark",
      complete: () => [...FAMILIES.map(themeSlug), "light", "dark", "system", "pick"],
      run: (args, io) => runTheme(session, args, io),
    },
    {
      name: "history",
      summary: "commands run in this session",
      run: (_args, io) => {
        const h = session.history();
        h.forEach((cmd, i) => io.print(`${String(i + 1).padStart(4)}  ${cmd}`));
      },
    },
    {
      name: "clear",
      summary: "clear the screen",
      aliases: ["cls"],
      run: () => session.clear(),
    },
    {
      name: "about",
      summary: "what this is and where the data comes from",
      run: (_args, io) => {
        io.print("clairvoyance · an IP and network toolbox that runs on Cloudflare Workers");
        io.kv([
          ["you", "request.cf on the edge that answered: no geolocation database"],
          ["ipv4/ipv6", "/cdn-cgi/trace on 1.0.0.1 and 2606:4700:4700::1111"],
          ["whois", "RDAP, bootstrapped by rdap.org"],
          ["stack", "AshlarJS + AshlarUI on Solid 2 · two Workers joined by a service binding"],
        ]);
      },
    },
  ];
  return commands;
}
