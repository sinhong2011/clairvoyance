// `fetch`: the whole connection on one screen, in the style of neofetch. A
// logo on the left, one line per fact on the right, the theme's colours below.
// Everything here is pure so the rows and the copied text can be tested.

import type { Connection } from "@clairvoyance/core";
import { shortGpu } from "./fingerprint";
import { countryName, flag } from "./format";
import { en, type Messages } from "./i18n/en";

// ---------- the logo ----------

/** Outline or pupil: the two colours of the favicon. */
export type LogoPart = { text: string; pupil?: boolean };

/** The favicon's eye in block characters, for the copied text: 21 columns, 6 rows. The page draws it as SVG. */
export const LOGO: LogoPart[][] = [
  [{ text: "     ▄▄▀▀▀▀▀▀▀▄▄" }],
  [{ text: "  ▄▀▀    " }, { text: "▄▄▄", pupil: true }, { text: "    ▀▀▄" }],
  [{ text: "▄▀     " }, { text: "███████", pupil: true }, { text: "     ▀▄" }],
  [{ text: "▀▄     " }, { text: "███████", pupil: true }, { text: "     ▄▀" }],
  [{ text: "  ▀▄▄    " }, { text: "▀▀▀", pupil: true }, { text: "    ▄▄▀" }],
  [{ text: "     ▀▀▄▄▄▄▄▄▄▀▀" }],
];

export const LOGO_WIDTH = Math.max(...LOGO.map((line) => line.reduce((n, p) => n + [...p.text].length, 0)));

// ---------- the browser, from its user agent ----------

export type Agent = { browser: string | null; os: string | null };

/** Browser and OS by name. The UA is all there is; macOS has said 10.15.7 since 2020, so it gets no version. */
export function parseAgent(ua: string | null | undefined, touchPoints = 0): Agent {
  if (!ua) return { browser: null, os: null };
  const v = (re: RegExp) => re.exec(ua)?.[1];
  let browser: string | null = null;
  let ver: string | undefined;
  if ((ver = v(/EdgA?\/(\d+)/) ?? v(/EdgiOS\/(\d+)/))) browser = `Edge ${ver}`;
  else if ((ver = v(/OPR\/(\d+)/))) browser = `Opera ${ver}`;
  else if ((ver = v(/SamsungBrowser\/(\d+)/))) browser = `Samsung Internet ${ver}`;
  else if ((ver = v(/(?:Firefox|FxiOS)\/(\d+)/))) browser = `Firefox ${ver}`;
  else if ((ver = v(/CriOS\/(\d+)/) ?? v(/Chrome\/(\d+)/))) browser = `Chrome ${ver}`;
  else if ((ver = v(/Version\/(\d+(?:\.\d+)?).*Safari/))) browser = `Safari ${ver}`;

  let os: string | null = null;
  const ios = v(/(?:iPhone|CPU) OS (\d+(?:_\d+)?)/)?.replace("_", ".");
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) os = ios ? `iPadOS ${ios}` : "iPadOS";
  else if (/iPhone|iPod/.test(ua)) os = ios ? `iOS ${ios}` : "iOS";
  else if ((ver = v(/Android (\d+(?:\.\d+)?)/))) os = `Android ${ver}`;
  else if (/Windows NT/.test(ua)) os = "Windows";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return { browser, os };
}

// ---------- the rows ----------

export type FetchInput = {
  connection: Connection | null;
  /** Each family's own address: a string, "none" (no route), or null while it is still being tested. */
  v4: string | "none" | null;
  v6: string | "none" | null;
  agent: Agent;
  browserTimezone: string | null;
  languages: string[];
  screen: string | null;
  cores: number | null;
  memoryGb: number | null;
  gpu: string | null;
  browserId: string | null;
  theme: string;
  font: string;
  uptimeSeconds: number;
  commands: number;
  /** Cloudflare WARP carried the probe requests. */
  warp: boolean;
  /** For country names. */
  locale: string;
  /** Hide every address, for a screenshot. */
  hideIp: boolean;
};

export type Row = { label: string; value: string; tone?: "warn" | "ok" | "dim" };

export const HIDDEN_IP = "•••.•••.•••.•••";

export function fetchRows(x: FetchInput, l: Messages["fetch"] = en.fetch): Row[] {
  const rows: Row[] = [];
  const add = (label: string, value: string | null | undefined, tone?: Row["tone"]) => {
    if (value) rows.push({ label, value, tone });
  };
  const ip = (a: string) => (x.hideIp ? HIDDEN_IP : a);
  const c = x.connection;

  if (c) add(l.ip, `${ip(c.ip)}${c.family ? ` (IPv${c.family})` : ""}`);
  add(l.stack, stack(x.v4, x.v6, l), x.v4 === null || x.v6 === null ? "dim" : undefined);
  if (c) {
    const net = [c.network.organization, c.network.asn ? `AS${c.network.asn}` : null, x.warp ? "WARP" : null].filter(Boolean).join(" · ");
    add(l.network, net);
    const country = c.location.country;
    const place = [c.location.city, c.location.region, countryName(country, x.locale) ?? country].filter(Boolean);
    // City and region are often the same (Tokyo, Tokyo).
    const unique = place.filter((p, i) => place.indexOf(p) === i);
    add(l.location, unique.length ? `${country ? `${flag(country)} ` : ""}${unique.join(", ")}` : null);
    const ipTz = c.location.timezone;
    if (ipTz && x.browserTimezone && ipTz !== x.browserTimezone) add(l.timezone, l.timezoneDiffers(ipTz, x.browserTimezone), "warn");
    else add(l.timezone, ipTz ?? x.browserTimezone);
    const rtt = c.edge.quicRtt ?? c.edge.tcpRtt;
    add(l.edge, [c.edge.colo, c.edge.httpProtocol, rtt != null ? `${rtt} ms` : null].filter(Boolean).join(" · "));
    const kx = c.tls.keyExchange ? `${c.tls.keyExchange}${c.tls.postQuantum ? ` (${l.postQuantum})` : ""}` : null;
    add(l.tls, [c.edge.tlsVersion, kx].filter(Boolean).join(" · "), c.tls.postQuantum ? "ok" : undefined);
  }
  add(l.browser, x.agent.browser);
  add(l.os, x.agent.os);
  add(l.screen, x.screen);
  add(l.hardware, [x.cores ? l.cores(x.cores) : null, x.memoryGb ? `${x.memoryGb} GB` : null].filter(Boolean).join(" · "));
  add(l.gpu, x.gpu ? shortGpu(x.gpu) : null);
  add(l.languages, x.languages.join(", "));
  add(l.browserId, x.browserId ? x.browserId.match(/.{1,4}/g)!.join(" ") : null);
  add(l.theme, `${x.theme} · ${x.font}`);
  add(l.uptime, `${l.uptimeValue(x.uptimeSeconds)} · ${l.commands(x.commands)}`);
  return rows;
}

function stack(v4: string | "none" | null, v6: string | "none" | null, l: Messages["fetch"]): string {
  if (v4 === null || v6 === null) return l.testing;
  const has4 = v4 !== "none";
  const has6 = v6 !== "none";
  if (has4 && has6) return l.dual;
  if (has4) return l.v4only;
  if (has6) return l.v6only;
  return l.noRoute;
}

// ---------- as plain text ----------

/** Columns a character takes in a terminal: CJK and fullwidth forms take two. */
export function textWidth(s: string): number {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    n += (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) ? 2 : 1;
  }
  return n;
}

const padTo = (s: string, width: number) => s + " ".repeat(Math.max(0, width - textWidth(s)));

/** What `fetch --copy` puts on the clipboard: logo and rows side by side. */
export function fetchText(title: string, rows: Row[]): string {
  const labelWidth = Math.max(...rows.map((r) => textWidth(r.label)));
  const right = [title, "─".repeat(textWidth(title)), ...rows.map((r) => `${padTo(r.label, labelWidth)}  ${r.value}`)];
  const logo = LOGO.map((line) => line.map((p) => p.text).join(""));
  const lines: string[] = [];
  for (let i = 0; i < Math.max(logo.length, right.length); i++) {
    lines.push(`${padTo(logo[i] ?? "", LOGO_WIDTH)}   ${right[i] ?? ""}`.trimEnd());
  }
  return lines.join("\n");
}

export type FetchFlags = { hideIp: boolean; copy: boolean };

export function parseFetchArgs(args: string[]): FetchFlags | { error: string } {
  const flags: FetchFlags = { hideIp: false, copy: false };
  for (const a of args) {
    const k = a.toLowerCase();
    if (k === "--no-ip" || k === "-n" || k === "noip") flags.hideIp = true;
    else if (k === "--copy" || k === "-c" || k === "copy") flags.copy = true;
    else return { error: a };
  }
  return flags;
}
