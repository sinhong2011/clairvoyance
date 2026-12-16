import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import { analyze } from "../src/lib/findings";
import type { ProbeState } from "../src/lib/probe";
import { inRange, isRelayEgress, parseIp, sameExit, sameNetwork } from "../src/lib/relay";
import { assessWebRTC, parseCandidate, summarizeWebRTC, type WebRTCResult } from "../src/lib/webrtc";

describe("parseIp", () => {
  it("reads both families, compressed IPv6 and IPv4-mapped included", () => {
    expect(parseIp("10.0.0.1")).toEqual({ v: 4, n: 0x0a000001n });
    expect(parseIp("::ffff:10.0.0.1")).toEqual({ v: 4, n: 0x0a000001n });
    expect(parseIp("::1")).toEqual({ v: 6, n: 1n });
    expect(parseIp("[2001:db8::1]")).toEqual({ v: 6, n: 0x20010db8000000000000000000000001n });
    expect(parseIp("2001:db8:0:0:0:0:0:1")).toEqual(parseIp("2001:db8::1"));
    expect(parseIp("fe80::1%en0")).toEqual(parseIp("fe80::1"));
  });
  it("refuses what is not an address", () => {
    for (const s of ["", "256.0.0.1", "1.2.3", "abc.local", "1::2::3", "1:2:3:4:5:6:7:8:9", "1:2:3", "g::1"]) {
      expect(parseIp(s), s).toBeNull();
    }
  });
});

describe("ranges", () => {
  it("matches a prefix and nothing else", () => {
    expect(inRange("104.28.200.10", "104.28.0.0/16")).toBe(true);
    expect(inRange("104.29.0.1", "104.28.0.0/16")).toBe(false);
    expect(inRange("2a02:26f7:1234::1", "2a02:26f7::/32")).toBe(true);
    expect(inRange("2a02:26f8::1", "2a02:26f7::/32")).toBe(false);
    expect(inRange("104.28.0.1", "2a02:26f7::/32")).toBe(false);
  });
  it("knows iCloud Private Relay exits", () => {
    expect(isRelayEgress("104.28.200.10")).toBe(true);
    expect(isRelayEgress("172.225.4.4")).toBe(true);
    expect(isRelayEgress("2a02:26f7:1234::1")).toBe(true);
    expect(isRelayEgress("203.0.113.9")).toBe(false);
    expect(isRelayEgress(null)).toBe(false);
  });
  it("puts neighbours in one network", () => {
    expect(sameNetwork("198.51.100.7", "198.51.100.200")).toBe(true);
    expect(sameNetwork("198.51.100.7", "198.51.101.7")).toBe(false);
    expect(sameNetwork("2001:db8:1:aa::1", "2001:db8:1:bb::2")).toBe(true);
    expect(sameNetwork("2001:db8:1::1", "2001:db8:2::1")).toBe(false);
    expect(sameNetwork("198.51.100.7", "2001:db8::1")).toBe(false);
    expect(sameExit("104.28.200.10", "2a02:26f7:1234::1")).toBe(true);
    expect(sameExit("104.28.200.10", "203.0.113.9")).toBe(false);
  });
});

const rtc = (...ips: string[]): WebRTCResult => ({
  supported: true,
  ms: 10,
  candidates: ips.map((ip, i) => parseCandidate(`candidate:${i} 1 udp 1 ${ip} ${i + 1} typ srflx`)!),
});

describe("webrtc behind a relay", () => {
  it("takes another exit of the same relay for what it is", () => {
    const r = rtc("104.28.200.12");
    const s = summarizeWebRTC(r, ["104.28.200.10"]);
    expect(s.leaked).toEqual([]);
    expect(s.siblings).toEqual(["104.28.200.12"]);
    expect(assessWebRTC(r, ["104.28.200.10"])[0]!.tone).toBe("ok");
  });
  it("also across families and relay partners", () => {
    expect(summarizeWebRTC(rtc("172.225.4.4"), ["2a02:26f7:1234::1"]).leaked).toEqual([]);
  });
  it("and for neighbouring exits of a VPN", () => {
    expect(summarizeWebRTC(rtc("198.51.100.200"), ["198.51.100.7"]).leaked).toEqual([]);
  });
  it("still flags a home address behind the relay", () => {
    const r = rtc("203.0.113.50");
    expect(summarizeWebRTC(r, ["104.28.200.10"]).leaked).toEqual(["203.0.113.50"]);
    expect(assessWebRTC(r, ["104.28.200.10"])[0]!.tone).toBe("warn");
  });
});

const conn = (ip: string): Connection => ({
  ip,
  family: ip.includes(":") ? 6 : 4,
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
  },
  network: { asn: 36183, organization: "Akamai Technologies, Inc." },
  edge: { colo: "TPE", httpProtocol: null, tlsVersion: null, tlsCipher: null, tcpRtt: null, quicRtt: null, deliveryRateBps: null },
  tls: { keyExchange: null, postQuantum: null, ciphersSha1: null, extensionsSha1: null, helloLength: null },
  proxy: { forwardedFor: [], via: null, forwarded: null, other: [] },
  client: { userAgent: null, acceptLanguage: null, headerOrder: null },
  observedAt: "2026-12-15T12:00:00Z",
});
const ok = (ip: string, loc = "TW", warp = "off"): ProbeState => ({
  status: "ok",
  trace: { ip, loc, colo: "TPE", warp, http: "http/2", tls: "TLSv1.3", ms: 10 },
});
const fail: ProbeState = { status: "fail", error: "no route" };

describe("analyze behind a relay", () => {
  it("says the relay is on instead of calling it a route split", () => {
    const f = analyze({ connection: conn("2a02:26f7:1234::1"), v4: ok("104.28.200.10"), v6: fail, browser: null });
    expect(f.some((x) => x.text.includes("proxy rules"))).toBe(false);
    expect(f.some((x) => x.tone === "info" && x.text.includes("iCloud Private Relay"))).toBe(true);
  });
  it("does not call two relayed families a bypass", () => {
    const f = analyze({ connection: conn("104.28.200.10"), v4: ok("104.28.200.10", "TW"), v6: ok("2a02:26f7:1234::1", "JP"), browser: null });
    expect(f.some((x) => x.tone === "warn")).toBe(false);
  });
  it("still reports a split when one route skips the relay", () => {
    const f = analyze({ connection: conn("104.28.200.10"), v4: ok("203.0.113.9"), v6: fail, browser: null });
    expect(f.some((x) => x.tone === "warn" && x.text.includes("proxy rules"))).toBe(true);
  });
  it("leaves WARP to its own finding", () => {
    const f = analyze({ connection: conn("104.28.200.10"), v4: ok("104.28.200.10", "TW", "on"), v6: fail, browser: null });
    expect(f.filter((x) => x.tone === "info").map((x) => x.text)).toEqual(["Cloudflare WARP is on for this connection"]);
  });
});
