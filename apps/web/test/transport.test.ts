import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import { analyzeTransport, claimedBrowser } from "../src/lib/findings";
import { formatBps, pingStats, sparkline } from "../src/lib/format";

const CHROME_140 = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const FIREFOX_120 = "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0";

function conn(over: { ua?: string; group?: string | null; http?: string; xff?: string[]; via?: string } = {}): Connection {
  const group = over.group === undefined ? "X25519MLKEM768" : over.group;
  return {
    ip: "203.0.113.9",
    family: 4,
    location: { country: "TW", region: null, city: null, postalCode: null, continent: null, latitude: null, longitude: null, timezone: null, eu: false },
    network: { asn: 1, organization: null },
    edge: { colo: "TPE", httpProtocol: over.http ?? "HTTP/2", tlsVersion: "TLSv1.3", tlsCipher: null, tcpRtt: null, quicRtt: null, deliveryRateBps: null },
    tls: { keyExchange: group, postQuantum: group === null ? null : /mlkem/i.test(group), ciphersSha1: null, extensionsSha1: null, helloLength: null },
    proxy: { forwardedFor: over.xff ?? [], via: over.via ?? null, forwarded: null, other: [] },
    client: { userAgent: over.ua ?? CHROME_140, acceptLanguage: null, headerOrder: null },
    observedAt: "2026-12-15T00:00:00Z",
  };
}

describe("claimedBrowser", () => {
  it("reads desktop Chrome and Firefox, skips mobile and others", () => {
    expect(claimedBrowser(CHROME_140)).toEqual({ name: "chrome", major: 140 });
    expect(claimedBrowser(FIREFOX_120)).toEqual({ name: "firefox", major: 120 });
    expect(claimedBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1")).toBeNull();
    expect(claimedBrowser("curl/8.7.1")).toBeNull();
  });
});

describe("analyzeTransport", () => {
  it("credits a post-quantum handshake", () => {
    expect(analyzeTransport(conn())).toEqual([expect.objectContaining({ tone: "ok", text: expect.stringContaining("post-quantum") })]);
  });

  it("warns when a PQ-capable browser arrives with a classical key exchange", () => {
    const f = analyzeTransport(conn({ group: "X25519" }));
    expect(f[0]).toMatchObject({ tone: "warn" });
    expect(f[0]!.text).toContain("re-encrypting");
  });

  it("stays calm for an older browser without PQ", () => {
    expect(analyzeTransport(conn({ ua: FIREFOX_120, group: "X25519" }))[0]).toMatchObject({ tone: "dim" });
  });

  it("says nothing about PQ when the edge did not report the group", () => {
    expect(analyzeTransport(conn({ group: null }))).toEqual([]);
  });

  it("reports proxy headers and HTTP/1.1 from a browser", () => {
    const f = analyzeTransport(conn({ xff: ["10.0.0.5"], via: "1.1 squid", http: "HTTP/1.1" }));
    expect(f.some((x) => x.tone === "warn" && x.text.includes("X-Forwarded-For 10.0.0.5") && x.text.includes("Via 1.1 squid"))).toBe(true);
    expect(f.some((x) => x.text.includes("HTTP/1.1"))).toBe(true);
  });
});

describe("ping maths", () => {
  it("summarises samples, counting lost ones", () => {
    const s = pingStats([10, 14, null, 12]);
    expect(s).toMatchObject({ sent: 4, received: 3, min: 10, max: 14, loss: 25 });
    expect(s!.avg).toBeCloseTo(12);
    expect(s!.jitter).toBeCloseTo(3); // |14-10| and |12-14|
    expect(pingStats([null, null])).toBeNull();
  });

  it("draws a sparkline with gaps", () => {
    expect(sparkline([1, 8, null])).toBe("▁█×");
    expect(sparkline([5, 5])).toBe("▁▁");
    expect(sparkline([])).toBe("");
  });

  it("formats rates", () => {
    expect(formatBps(25_628_312)).toBe("25.6 Mbps");
    expect(formatBps(940_000)).toBe("940 kbps");
    expect(formatBps(1_200_000_000)).toBe("1.2 Gbps");
  });
});
