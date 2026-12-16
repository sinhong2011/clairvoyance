// The pure side of `hackme`: an attacker's-eye recon dossier of what any
// website can read without asking, a stealth/defense grade (A–F) with
// hardening tips, and passive open-port / CVE parsing from Shodan InternetDB.
// Nothing here touches the network or DOM.

import { hasProxyEvidence, type Connection } from "@clairvoyance/core";
import { utcOffset, type Finding } from "./findings";
import type { Fingerprint } from "./fingerprint";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["hackme"]["verdicts"];
type PortsVerdicts = Messages["hackme"]["ports"]["verdicts"];

export const SHODAN_HOST = "internetdb.shodan.io";
export const HIDDEN_IP = "•••.•••.•••.•••";

// ---------- arguments ----------

export type HackmeArgs =
  | { mode: "recon"; hideIp: boolean }
  | { mode: "ports"; ip: string | null }
  | { error: "usage" };

/** `hackme [--no-ip|-n]` or `hackme ports [ipv4]`. */
export function parseHackmeArgs(args: readonly string[]): HackmeArgs {
  if (!args.length) return { mode: "recon", hideIp: false };
  const [first = "", ...rest] = args;
  const sub = first.toLowerCase();
  if (sub === "ports" || sub === "shodan" || sub === "osint") {
    if (rest.length > 1) return { error: "usage" };
    return { mode: "ports", ip: rest[0] ?? null };
  }
  let hideIp = false;
  for (const a of args) {
    const f = a.toLowerCase();
    if (f === "--no-ip" || f === "-n" || f === "--hide-ip") hideIp = true;
    else return { error: "usage" };
  }
  return { mode: "recon", hideIp };
}

/** Strict dotted-quad IPv4 check (Shodan InternetDB indexes IPv4 only). */
export function isIpv4(s: string): boolean {
  const parts = s.trim().split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255 && (p.length === 1 || !p.startsWith("0")));
}

// ---------- silent browser recon ----------

export type PermissionReading = { name: string; state: "granted" | "prompt" | "denied" };

export type SilentSignals = {
  battery: { level: number; charging: boolean } | null;
  devices: { cameras: number; mics: number; speakers: number } | null;
  permissions: PermissionReading[];
  colorScheme: "dark" | "light" | null;
  reducedMotion: boolean;
  hdr: boolean;
  gamut: "rec2020" | "p3" | "srgb" | null;
  touchPoints: number;
  cookies: boolean;
  gpc: boolean;
  dnt: boolean;
  webdriver: boolean;
  storageQuotaGb: number | null;
};

export type HackmeInput = {
  connection: Connection | null;
  ip: string | null;
  hideIp: boolean;
  browserTimezone: string | null;
  languages: string[];
  agent: { browser: string | null; os: string | null };
  screen: string | null;
  cores: number | null;
  memoryGb: number | null;
  fingerprint: Fingerprint | null;
  webrtcLeaks: number;
  webrtcLanExposed: boolean;
  signals: SilentSignals;
};

export type StealthGrade = "A" | "B" | "C" | "D" | "F";

export type StealthScore = {
  score: number;
  grade: StealthGrade;
  grantedPermissions: string[];
  tzMismatch: boolean;
};

const gradeFor = (score: number): StealthGrade =>
  score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F";

/** True when the IP's timezone and browser's timezone have different UTC offsets. */
export function hasTimezoneMismatch(ipTz: string | null | undefined, browserTz: string | null | undefined): boolean {
  if (!ipTz || !browserTz || ipTz === browserTz) return false;
  const a = utcOffset(ipTz);
  const b = utcOffset(browserTz);
  return a !== null && b !== null ? a !== b : true;
}

/**
 * Scores how hard this browser is to track or fingerprint (0–100, A–F).
 * Higher is more private / better hardened.
 */
export function scoreStealth(input: HackmeInput): StealthScore {
  let score = 100;
  const fp = input.fingerprint;
  if (fp) {
    if (!fp.canvasNoise) score -= 20;
    if (fp.gpu) score -= 12;
    if (fp.fonts.length >= 15) score -= 10;
    else if (fp.fonts.length >= 5) score -= 5;
  }
  if (input.webrtcLeaks > 0) score -= 25;
  if (input.webrtcLanExposed) score -= 10;
  if (input.signals.battery) score -= 8;
  if (input.signals.devices && input.signals.devices.cameras + input.signals.devices.mics > 0) score -= 6;

  const grantedPermissions = input.signals.permissions.filter((p) => p.state === "granted").map((p) => p.name);
  score -= Math.min(20, grantedPermissions.length * 10);

  const tzMismatch = hasTimezoneMismatch(input.connection?.location.timezone, input.browserTimezone);
  if (tzMismatch) score -= 8;
  if (input.connection?.proxy && hasProxyEvidence(input.connection.proxy)) score -= 6;
  if (input.connection?.tls && !input.connection.tls.postQuantum) score -= 5;
  if (input.signals.gpc) score += 5;

  const clamped = Math.max(0, Math.min(100, score));
  return { score: clamped, grade: gradeFor(clamped), grantedPermissions, tzMismatch };
}

/** Attacker-POV findings and hardening advice, in the language of `v`. */
export function assessHackme(input: HackmeInput, v: Verdicts = en.hackme.verdicts): Finding[] {
  const s = scoreStealth(input);
  const out: Finding[] = [];
  out.push(
    s.grade === "A" || s.grade === "B"
      ? { tone: "ok", text: v.stealthGood(s.grade, s.score) }
      : s.grade === "C"
        ? { tone: "info", text: v.stealthFair(s.grade, s.score) }
        : { tone: "warn", text: v.stealthPoor(s.grade, s.score) },
  );

  if (input.webrtcLeaks > 0) out.push({ tone: "warn", text: v.webrtcLeak });
  if (input.webrtcLanExposed) out.push({ tone: "warn", text: v.lanExposed });
  if (s.grantedPermissions.length) out.push({ tone: "warn", text: v.granted(s.grantedPermissions.join(", ")) });

  if (input.fingerprint) {
    if (input.fingerprint.canvasNoise) out.push({ tone: "ok", text: v.canvasNoiseOn });
    else out.push({ tone: "warn", text: v.fingerprintStable });
  }
  if (input.signals.battery) out.push({ tone: "info", text: v.batteryExposed });
  if (input.signals.devices && input.signals.devices.cameras + input.signals.devices.mics > 0) {
    out.push({ tone: "info", text: v.devicesExposed(input.signals.devices.cameras, input.signals.devices.mics) });
  }
  if (s.tzMismatch) out.push({ tone: "info", text: v.tzMismatch });
  if (input.connection?.tls?.postQuantum) out.push({ tone: "ok", text: v.pqTls });
  if (input.signals.gpc) out.push({ tone: "ok", text: v.gpcOn });

  return out;
}

// ---------- Shodan InternetDB ----------

export type InternetDbResult = {
  ip: string;
  found: boolean;
  ports: number[];
  hostnames: string[];
  cpes: string[];
  tags: string[];
  vulns: string[];
};

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const numList = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isInteger(x)).sort((a, b) => a - b) : [];

/** Turns an InternetDB HTTP status + JSON body into a typed result. 404 = no open ports recorded. */
export function parseInternetDb(ip: string, status: number, body: unknown): InternetDbResult {
  if (status === 404 || !body || typeof body !== "object") {
    return { ip, found: false, ports: [], hostnames: [], cpes: [], tags: [], vulns: [] };
  }
  const b = body as Record<string, unknown>;
  return {
    ip: typeof b.ip === "string" ? b.ip : ip,
    found: true,
    ports: numList(b.ports),
    hostnames: strList(b.hostnames),
    cpes: strList(b.cpes),
    tags: strList(b.tags),
    vulns: strList(b.vulns),
  };
}

const BAD_TAGS = new Set(["compromised", "malware", "botnet", "doublepulsar", "ransomware"]);

export function assessPorts(r: InternetDbResult, v: PortsVerdicts = en.hackme.ports.verdicts): Finding[] {
  if (!r.found || !r.ports.length) return [{ tone: "ok", text: v.none }];
  const out: Finding[] = [];
  if (r.vulns.length) out.push({ tone: "warn", text: v.vulns(r.vulns.length) });
  out.push({ tone: r.vulns.length ? "warn" : "info", text: v.open(r.ports.length) });
  if (r.tags.some((t) => BAD_TAGS.has(t.toLowerCase()))) out.push({ tone: "warn", text: v.flagged });
  out.push({ tone: "dim", text: v.sharedIpNote });
  return out;
}
