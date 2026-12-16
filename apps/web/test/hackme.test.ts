import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import type { Fingerprint } from "../src/lib/fingerprint";
import { en } from "../src/lib/i18n/en";
import { ja } from "../src/lib/i18n/ja";
import { ko } from "../src/lib/i18n/ko";
import { zhHans } from "../src/lib/i18n/zh-Hans";
import { zhHant } from "../src/lib/i18n/zh-Hant";
import {
  assessHackme,
  assessPorts,
  hasTimezoneMismatch,
  isIpv4,
  parseHackmeArgs,
  parseInternetDb,
  scoreStealth,
  type HackmeInput,
  type SilentSignals,
} from "../src/lib/hackme";

const baseSignals = (over: Partial<SilentSignals> = {}): SilentSignals => ({
  battery: null,
  devices: null,
  permissions: [],
  colorScheme: "dark",
  reducedMotion: false,
  hdr: false,
  gamut: "srgb",
  touchPoints: 0,
  cookies: true,
  gpc: true,
  dnt: false,
  webdriver: false,
  storageQuotaGb: null,
  ...over,
});

const baseFp = (over: Partial<Fingerprint> = {}): Fingerprint => ({
  id: "e2127976302aae62",
  parts: [],
  canvasNoise: true,
  gpu: null,
  fonts: ["Arial"],
  fontsTested: 50,
  ms: 12,
  ...over,
});

const baseConn = (over: Partial<Connection> = {}): Connection => ({
  ip: "203.0.113.42",
  family: 4,
  location: {
    country: "JP",
    region: "Tokyo",
    city: "Tokyo",
    postalCode: null,
    continent: "AS",
    latitude: 35.68,
    longitude: 139.76,
    timezone: "Asia/Tokyo",
    eu: false,
  },
  network: { asn: 2516, organization: "KDDI" },
  edge: { colo: "NRT", httpProtocol: "HTTP/3", tlsVersion: "TLSv1.3", tlsCipher: null, tcpRtt: null, quicRtt: null, deliveryRateBps: null },
  tls: { keyExchange: "X25519MLKEM768", postQuantum: true, ciphersSha1: null, extensionsSha1: null, helloLength: null },
  proxy: { forwardedFor: [], via: null, forwarded: null, other: [] },
  client: { userAgent: null, acceptLanguage: null, headerOrder: null },
  observedAt: "2026-12-16T00:00:00Z",
  ...over,
});

const baseInput = (over: Partial<HackmeInput> = {}): HackmeInput => ({
  connection: baseConn(),
  ip: "203.0.113.42",
  hideIp: false,
  browserTimezone: "Asia/Tokyo",
  languages: ["en-US"],
  agent: { browser: "Firefox 135", os: "macOS" },
  screen: "1440×900 @2x",
  cores: 8,
  memoryGb: null,
  fingerprint: baseFp(),
  webrtcLeaks: 0,
  webrtcLanExposed: false,
  signals: baseSignals(),
  ...over,
});

describe("parseHackmeArgs", () => {
  it("defaults to recon mode", () => {
    expect(parseHackmeArgs([])).toEqual({ mode: "recon", hideIp: false });
  });
  it("parses --no-ip and -n", () => {
    expect(parseHackmeArgs(["--no-ip"])).toEqual({ mode: "recon", hideIp: true });
    expect(parseHackmeArgs(["-n"])).toEqual({ mode: "recon", hideIp: true });
  });
  it("parses ports subcommand and optional IP", () => {
    expect(parseHackmeArgs(["ports"])).toEqual({ mode: "ports", ip: null });
    expect(parseHackmeArgs(["ports", "1.1.1.1"])).toEqual({ mode: "ports", ip: "1.1.1.1" });
    expect(parseHackmeArgs(["shodan", "8.8.8.8"])).toEqual({ mode: "ports", ip: "8.8.8.8" });
  });
  it("rejects unknown flags or extra arguments", () => {
    expect(parseHackmeArgs(["bogus"])).toEqual({ error: "usage" });
    expect(parseHackmeArgs(["ports", "1.1.1.1", "extra"])).toEqual({ error: "usage" });
  });
});

describe("isIpv4", () => {
  it("accepts valid dotted-quad IPv4", () => {
    expect(isIpv4("1.1.1.1")).toBe(true);
    expect(isIpv4("203.0.113.42")).toBe(true);
    expect(isIpv4("0.0.0.0")).toBe(true);
  });
  it("rejects IPv6, hostnames, and out-of-range octets", () => {
    expect(isIpv4("2606:4700:4700::1111")).toBe(false);
    expect(isIpv4("example.com")).toBe(false);
    expect(isIpv4("256.1.1.1")).toBe(false);
    expect(isIpv4("01.1.1.1")).toBe(false);
  });
});

describe("hasTimezoneMismatch", () => {
  it("detects different UTC offsets", () => {
    expect(hasTimezoneMismatch("Asia/Tokyo", "Asia/Taipei")).toBe(true);
    expect(hasTimezoneMismatch("Asia/Tokyo", "Asia/Tokyo")).toBe(false);
    expect(hasTimezoneMismatch(null, "Asia/Tokyo")).toBe(false);
  });
});

describe("scoreStealth & assessHackme", () => {
  it("gives a hardened browser an A", () => {
    const sc = scoreStealth(baseInput());
    expect(sc.grade).toBe("A");
    expect(sc.score).toBe(100);
    const findings = assessHackme(baseInput());
    expect(findings[0]?.tone).toBe("ok");
    expect(findings.some((f) => f.text === en.hackme.verdicts.canvasNoiseOn)).toBe(true);
    expect(findings.some((f) => f.text === en.hackme.verdicts.pqTls)).toBe(true);
  });

  it("drops the grade when leaks, permissions, and stable fingerprint are present", () => {
    const exposed = baseInput({
      browserTimezone: "Asia/Taipei",
      fingerprint: baseFp({ canvasNoise: false, gpu: "Apple M1 Pro", fonts: Array.from({ length: 25 }, (_, i) => `F${i}`) }),
      webrtcLeaks: 1,
      webrtcLanExposed: true,
      signals: baseSignals({
        gpc: false,
        battery: { level: 82, charging: true },
        devices: { cameras: 1, mics: 2, speakers: 1 },
        permissions: [{ name: "geolocation", state: "granted" }],
      }),
    });
    const sc = scoreStealth(exposed);
    expect(sc.grade).toBe("F");
    expect(sc.grantedPermissions).toEqual(["geolocation"]);
    expect(sc.tzMismatch).toBe(true);

    const findings = assessHackme(exposed, zhHant.hackme.verdicts);
    expect(findings[0]?.tone).toBe("warn");
    expect(findings.some((f) => f.text.includes("geolocation"))).toBe(true);
    expect(findings.some((f) => f.text === zhHant.hackme.verdicts.webrtcLeak)).toBe(true);
  });
});

describe("Shodan InternetDB parsing & verdicts", () => {
  it("treats 404 as clean (no open ports recorded)", () => {
    const r = parseInternetDb("203.0.113.42", 404, { detail: "No information available" });
    expect(r.found).toBe(false);
    expect(r.ports).toEqual([]);
    const f = assessPorts(r);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tone: "ok", text: en.hackme.ports.verdicts.none });
  });

  it("parses open ports, CVEs, and bad tags", () => {
    const r = parseInternetDb("1.1.1.1", 200, {
      ip: "1.1.1.1",
      ports: [443, 80, 22],
      hostnames: ["one.one.one.one"],
      cpes: ["cpe:/a:nginx:nginx"],
      tags: ["cloud", "compromised"],
      vulns: ["CVE-2024-0001", "CVE-2024-0002"],
    });
    expect(r.found).toBe(true);
    expect(r.ports).toEqual([22, 80, 443]);
    const f = assessPorts(r);
    expect(f.some((x) => x.tone === "warn" && x.text.includes("2 known CVE"))).toBe(true);
    expect(f.some((x) => x.text === en.hackme.ports.verdicts.flagged)).toBe(true);
  });
});

describe("hackme catalogs", () => {
  it("fill every dynamic message in all five languages", () => {
    for (const m of [en, ja, ko, zhHans, zhHant]) {
      expect(m.hackme.cores(8)).toContain("8");
      expect(m.hackme.mediaCount(1, 2, 1)).toContain("2");
      expect(m.hackme.verdicts.stealthGood("A", 95)).toContain("95");
      expect(m.hackme.ports.verdicts.open(3)).toContain("3");
      expect(m.hackme.ports.verdicts.vulns(2)).toContain("2");
    }
  });
});
