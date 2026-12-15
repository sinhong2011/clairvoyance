import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import { assessDns, mergeResolvers, parseIpleak, parseSurfshark, publicResolverName, type DnsLeakResult } from "../src/lib/dnsleak";
import { assessFingerprint, combine, formatId, hash53, shortGpu, type Fingerprint } from "../src/lib/fingerprint";
import { applyFont, cleanFamily, clampSize, fontMap, fontScript, normalizeSettings } from "../src/lib/fonts";
import { assessWebRTC, dedupeCandidates, parseCandidate, summarizeWebRTC, type WebRTCResult } from "../src/lib/webrtc";

const conn = (country = "TW", org = "Chunghwa Telecom Co., Ltd."): Connection => ({
  ip: "203.0.113.9",
  family: 4,
  location: {
    country,
    region: null,
    city: null,
    postalCode: null,
    continent: "AS",
    latitude: null,
    longitude: null,
    timezone: "Asia/Taipei",
    eu: false,
  },
  network: { asn: 3462, organization: org },
  edge: { colo: "TPE", httpProtocol: null, tlsVersion: null, tlsCipher: null, tcpRtt: null, quicRtt: null, deliveryRateBps: null },
  tls: { keyExchange: null, postQuantum: null, ciphersSha1: null, extensionsSha1: null, helloLength: null },
  proxy: { forwardedFor: [], via: null, forwarded: null, other: [] },
  client: { userAgent: null, acceptLanguage: null, headerOrder: null },
  observedAt: "2026-12-15T12:00:00Z",
});

describe("webrtc", () => {
  it("parses host, mDNS and server-reflexive candidates", () => {
    expect(parseCandidate("candidate:842163049 1 udp 1677729535 203.0.113.5 54321 typ srflx raddr 0.0.0.0 rport 0 generation 0")).toEqual({
      address: "203.0.113.5",
      port: 54321,
      protocol: "udp",
      type: "srflx",
      mdns: false,
    });
    expect(parseCandidate("a=candidate:1 1 UDP 2122260223 4b1f0c3e-aaaa-bbbb.local 53682 typ host")?.mdns).toBe(true);
    expect(parseCandidate("candidate:1 1 udp 1 2001:db8::5 9 typ host")?.address).toBe("2001:db8::5");
    expect(parseCandidate("not a candidate")).toBeNull();
  });

  it("dedupes by type and address", () => {
    const c = parseCandidate("candidate:1 1 udp 1 198.51.100.2 1 typ srflx")!;
    expect(dedupeCandidates([c, { ...c, port: 2 }, { ...c, type: "host" }])).toHaveLength(2);
  });

  const result = (lines: string[]): WebRTCResult => ({
    supported: true,
    ms: 10,
    candidates: lines.map((l) => parseCandidate(l)!),
  });

  it("flags a public address no probe left from", () => {
    const r = result(["candidate:1 1 udp 1 198.51.100.7 1 typ srflx", "candidate:2 1 udp 1 abc.local 2 typ host"]);
    const s = summarizeWebRTC(r, ["203.0.113.9"]);
    expect(s.leaked).toEqual(["198.51.100.7"]);
    expect(s.mdns).toBe(true);
    const f = assessWebRTC(r, ["203.0.113.9"]);
    expect(f[0]!.tone).toBe("warn");
    expect(f[1]).toEqual({ tone: "ok", text: "local addresses are hidden behind mDNS names" });
  });

  it("passes when STUN sees the same address the page did", () => {
    const r = result(["candidate:1 1 udp 1 203.0.113.9 1 typ srflx"]);
    expect(assessWebRTC(r, ["203.0.113.9"])[0]!.tone).toBe("ok");
  });

  it("warns about an exposed LAN address", () => {
    const r = result(["candidate:1 1 udp 1 192.168.1.20 1 typ host"]);
    expect(assessWebRTC(r, []).some((f) => f.tone === "warn" && f.text.includes("192.168.1.20"))).toBe(true);
  });

  it("reports WebRTC turned off and no candidates", () => {
    expect(assessWebRTC({ supported: false, candidates: [], ms: 0 }, [])[0]!.tone).toBe("ok");
    expect(assessWebRTC({ supported: true, candidates: [], ms: 0 }, [])[0]!.tone).toBe("dim");
  });
});

describe("dns leak", () => {
  const surfshark = {
    "140.204.30.44": { ISP: "Oracle Cloud", Country: "Japan", City: "Osaka", IP: "140.204.30.44", Leak: true, CountryCode: "JP" },
  };

  it("parses both services and merges by address", () => {
    const a = parseSurfshark(surfshark);
    const b = parseIpleak({ session: "x", ip: { "140.204.30.44": 1, "140.204.30.46": 2 } });
    expect(a[0]).toMatchObject({ ip: "140.204.30.44", country: "JP", isp: "Oracle Cloud" });
    const merged = mergeResolvers([b, a]);
    expect(merged).toHaveLength(2);
    expect(merged.find((r) => r.ip === "140.204.30.44")).toMatchObject({ country: "JP", seenBy: ["ipleak", "surfshark"] });
    expect(parseSurfshark(null)).toEqual([]);
    expect(parseIpleak({})).toEqual([]);
  });

  it("names public resolvers", () => {
    expect(publicResolverName("Google LLC")).toBe("Google Public DNS");
    expect(publicResolverName("Cloudflare, Inc.")).toBe("Cloudflare 1.1.1.1");
    expect(publicResolverName("Chunghwa Telecom")).toBeNull();
  });

  const res = (rows: Array<[ip: string, country: string, isp: string]>): DnsLeakResult => ({
    lookups: 6,
    failed: 0,
    ms: 100,
    resolvers: rows.map(([ip, country, isp]) => ({ ip, country, countryName: null, city: null, isp, seenBy: ["surfshark"] })),
  });

  it("warns when a non-anycast resolver is in another country", () => {
    const f = assessDns(res([["1.2.3.4", "JP", "Oracle Cloud"]]), conn("TW"));
    expect(f.some((x) => x.tone === "warn" && x.text.includes("JP"))).toBe(true);
  });

  it("only notes an anycast resolver abroad", () => {
    const f = assessDns(res([["8.8.8.8", "US", "Google LLC"]]), conn("TW"));
    expect(f.some((x) => x.tone === "warn")).toBe(false);
    expect(f.some((x) => x.text.includes("Google Public DNS"))).toBe(true);
  });

  it("passes a resolver run by the same network", () => {
    const f = assessDns(res([["168.95.1.1", "TW", "CHUNGHWA TELECOM"]]), conn("TW"));
    expect(f.map((x) => x.tone)).toEqual(["ok", "ok"]);
  });
});

describe("fingerprint", () => {
  it("hashes deterministically, independent of part order", () => {
    expect(hash53("abc")).toBe(hash53("abc"));
    expect(hash53("abc")).not.toBe(hash53("abd"));
    const a = combine([
      { id: "x", value: "1" },
      { id: "y", value: "2" },
    ]);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(
      combine([
        { id: "y", value: "2" },
        { id: "x", value: "1" },
      ]),
    ).toBe(a);
    expect(formatId("0123456789abcdef")).toBe("0123 4567 89ab cdef");
  });

  it("shortens WebGL renderer strings to the GPU model", () => {
    expect(shortGpu("ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)")).toBe("Apple M1 Pro");
    expect(shortGpu("ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("NVIDIA GeForce RTX 3080");
    expect(shortGpu("Mali-G78")).toBe("Mali-G78");
  });

  it("notes canvas noise and a readable GPU", () => {
    const fp: Fingerprint = { id: "0", parts: [], canvasNoise: true, gpu: "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro)", fonts: [], fontsTested: 50, ms: 1 };
    const tones = assessFingerprint(fp).map((f) => f.tone);
    expect(tones).toContain("ok");
    expect(tones).toContain("warn");
  });
});

describe("fonts", () => {
  it("normalizes stored settings field by field", () => {
    expect(normalizeSettings(null)).toEqual({ font: "maple", size: 13, ligatures: false });
    expect(normalizeSettings({ font: "fira", size: 99, ligatures: true })).toEqual({ font: "fira", size: 20, ligatures: true });
    expect(normalizeSettings({ font: "nope" }).font).toBe("maple");
    expect(normalizeSettings({ font: "custom", custom: 'Berkeley "Mono";}' })).toMatchObject({ font: "custom", custom: "Berkeley Mono" });
    expect(normalizeSettings({ font: "custom", custom: "" }).font).toBe("maple");
  });

  it("cleans family names and clamps sizes", () => {
    expect(cleanFamily("  a;b{c}<d>'e\"  ")).toBe("abcde");
    expect(clampSize(13.3)).toBe(13.5);
    expect(clampSize(4)).toBe(10);
  });

  it("applies settings as custom properties, the same way the pre-paint script does", () => {
    const props: Record<string, string> = {};
    const attrs: Record<string, string> = {};
    const fakeRoot = { style: { setProperty: (k: string, v: string) => (props[k] = v) }, setAttribute: (k: string, v: string) => (attrs[k] = v) };
    (globalThis as { document?: unknown }).document = { documentElement: fakeRoot };
    applyFont(fontMap(), "monospace", { font: "jetbrains", size: 15, ligatures: true });
    expect(props["--term-font"]).toBe("'JetBrains Mono Variable', monospace");
    expect(props["--term-size"]).toBe("15px");
    expect(props["--term-liga"]).toBe("normal");
    expect(attrs["data-font"]).toBe("jetbrains");
    applyFont(fontMap(), "monospace", { font: "custom", custom: 'x"; } body{' });
    expect(props["--term-font"]).toBe('"x  body", monospace');
    delete (globalThis as { document?: unknown }).document;
    // The inlined script must stand alone.
    expect(() => new Function(fontScript())).not.toThrow();
  });
});
