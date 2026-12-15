import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import { analyze, formatOffset, isLocalAddress, utcOffset } from "../src/lib/findings";
import { parseTrace, type ProbeState, type Trace } from "../src/lib/probe";

const at = new Date("2026-12-15T12:00:00Z");

const conn = (over: Partial<Connection["location"]> & { ip?: string } = {}): Connection => ({
  ip: over.ip ?? "203.0.113.9",
  family: 4,
  location: {
    country: "TW",
    region: null,
    city: null,
    postalCode: null,
    continent: "AS",
    latitude: null,
    longitude: null,
    timezone: "Asia/Taipei",
    eu: false,
    ...over,
  },
  network: { asn: 1, organization: "x" },
  edge: { colo: "TPE", httpProtocol: null, tlsVersion: null, tlsCipher: null, tcpRtt: null, quicRtt: null, deliveryRateBps: null },
  tls: { keyExchange: null, postQuantum: null, ciphersSha1: null, extensionsSha1: null, helloLength: null },
  proxy: { forwardedFor: [], via: null, forwarded: null, other: [] },
  client: { userAgent: null, acceptLanguage: null, headerOrder: null },
  observedAt: at.toISOString(),
});

const trace = (ip: string, loc = "TW", warp = "off"): ProbeState => ({
  status: "ok",
  trace: { ip, loc, colo: "TPE", warp, http: "http/2", tls: "TLSv1.3", ms: 10 } satisfies Trace,
});
const browser = (timezone: string) => ({
  timezone,
  languages: ["zh-TW"],
  platform: "macOS",
  screen: "",
  cores: 8,
  memoryGb: 8,
  gpc: false,
  dnt: false,
  webdriver: false,
  cookies: true,
});

describe("time zones", () => {
  it("reads offsets, half hours included", () => {
    expect(utcOffset("Asia/Taipei", at)).toBe(480);
    expect(utcOffset("Asia/Kolkata", at)).toBe(330);
    expect(utcOffset("America/Los_Angeles", at)).toBe(-480);
    expect(utcOffset("UTC", at)).toBe(0);
    expect(utcOffset("Not/AZone", at)).toBeNull();
    expect(formatOffset(330)).toBe("UTC+5:30");
    expect(formatOffset(-480)).toBe("UTC-8");
  });
});

describe("isLocalAddress", () => {
  it.each([
    ["127.0.0.1", true],
    ["10.1.2.3", true],
    ["172.20.0.1", true],
    ["172.32.0.1", false],
    ["192.168.1.1", true],
    ["100.64.0.1", true],
    ["::1", true],
    ["fd12:3456::1", true],
    ["fe80::1", true],
    ["8.8.8.8", false],
    ["2606:4700::1111", false],
  ])("%s → %s", (ip, local) => expect(isLocalAddress(ip)).toBe(local));
});

describe("analyze", () => {
  it("is quiet when everything agrees", () => {
    const f = analyze({ connection: conn(), v4: trace("203.0.113.9"), v6: trace("2001:db8::1"), browser: browser("Asia/Shanghai"), at });
    expect(f.every((x) => x.tone !== "warn")).toBe(true);
    expect(f.map((x) => x.text).join("\n")).toContain("dual-stack");
  });

  it("flags a time zone that does not match the IP", () => {
    const f = analyze({ connection: conn(), v4: { status: "idle" }, v6: { status: "idle" }, browser: browser("America/New_York"), at });
    expect(f[0]).toMatchObject({ tone: "warn" });
    expect(f[0]!.text).toContain("UTC-5");
  });

  it("flags IPv4 and IPv6 leaving from different countries", () => {
    const f = analyze({ connection: conn(), v4: trace("203.0.113.9", "JP"), v6: trace("2001:db8::1", "TW"), browser: null, at });
    expect(f.some((x) => x.tone === "warn" && x.text.includes("bypassing"))).toBe(true);
  });

  it("flags a page address that neither probe used, but not a local one", () => {
    const remote = analyze({ connection: conn({ ip: "198.51.100.1" }), v4: trace("203.0.113.9"), v6: { status: "fail", error: "unreachable" }, browser: null, at });
    expect(remote.some((x) => x.text.includes("different routes"))).toBe(true);
    const local = analyze({ connection: conn({ ip: "127.0.0.1" }), v4: trace("203.0.113.9"), v6: { status: "fail", error: "unreachable" }, browser: null, at });
    expect(local.some((x) => x.text.includes("different routes"))).toBe(false);
    expect(local.some((x) => x.text.includes("no IPv6 route"))).toBe(true);
  });

  it("notices WARP", () => {
    const f = analyze({ connection: conn(), v4: trace("203.0.113.9", "TW", "on"), v6: { status: "idle" }, browser: null, at });
    expect(f.some((x) => x.text.includes("WARP"))).toBe(true);
  });
});

describe("parseTrace", () => {
  it("reads key=value lines", () => {
    expect(parseTrace("fl=1\nip=1.2.3.4\nloc=JP\nwarp=off\n\n")).toEqual({ fl: "1", ip: "1.2.3.4", loc: "JP", warp: "off" });
  });
});
