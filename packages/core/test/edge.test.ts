import { describe, expect, it } from "vite-plus/test";
import { describeConnection, hasProxyEvidence, isPostQuantumGroup, parseCheckTarget, proxyEvidence } from "../src/index.ts";

describe("TLS and transport from request.cf", () => {
  it("reads the key exchange, fingerprints and delivery rate", () => {
    const c = describeConnection(new Request("https://x.test/", { headers: { "cf-connecting-ip": "203.0.113.9" } }), {
      tlsClientKeyExchangeGroup: "X25519MLKEM768",
      tlsClientCiphersSha1: "abc=",
      tlsClientExtensionsSha1: "def=",
      tlsClientHelloLength: "1605",
      clientQuicRtt: 23,
      edgeL4: { deliveryRate: 3_203_539 },
      requestHeaderNames: ["host", "user-agent"],
    });
    expect(c.tls).toEqual({ keyExchange: "X25519MLKEM768", postQuantum: true, ciphersSha1: "abc=", extensionsSha1: "def=", helloLength: 1605 });
    expect(c.edge.quicRtt).toBe(23);
    expect(c.edge.deliveryRateBps).toBe(3_203_539 * 8);
    expect(c.client.headerOrder).toEqual(["host", "user-agent"]);
  });

  it("leaves post-quantum unknown when the edge does not report the group", () => {
    const c = describeConnection(new Request("https://x.test/"), {});
    expect(c.tls.postQuantum).toBeNull();
    expect(c.edge.deliveryRateBps).toBeNull();
  });

  it("knows post-quantum groups", () => {
    expect(isPostQuantumGroup("X25519MLKEM768")).toBe(true);
    expect(isPostQuantumGroup("X25519Kyber768Draft00")).toBe(true);
    expect(isPostQuantumGroup("X25519")).toBe(false);
    expect(isPostQuantumGroup("P-256")).toBe(false);
  });
});

describe("proxyEvidence", () => {
  it("ignores the edge's own X-Forwarded-For entry", () => {
    const p = proxyEvidence(new Headers({ "x-forwarded-for": "203.0.113.9" }), "203.0.113.9");
    expect(hasProxyEvidence(p)).toBe(false);
  });

  it("reports addresses and headers a proxy added", () => {
    const p = proxyEvidence(
      new Headers({ "x-forwarded-for": "10.0.0.5, 203.0.113.9", via: "1.1 squid", "x-bluecoat-via": "abc" }),
      "203.0.113.9",
    );
    expect(p.forwardedFor).toEqual(["10.0.0.5"]);
    expect(p.via).toBe("1.1 squid");
    expect(p.other).toEqual([["x-bluecoat-via", "abc"]]);
    expect(hasProxyEvidence(p)).toBe(true);
  });
});

describe("parseCheckTarget", () => {
  it("accepts hosts and http(s) URLs", () => {
    expect(parseCheckTarget("example.com")).toEqual({ url: "https://example.com/", host: "example.com" });
    expect(parseCheckTarget("http://Example.com/a?b=1#frag")).toEqual({ url: "http://example.com/a?b=1", host: "example.com" });
    expect(parseCheckTarget("1.1.1.1")?.host).toBe("1.1.1.1");
  });

  it("refuses private, local and non-web targets", () => {
    for (const bad of ["", "localhost", "http://127.0.0.1", "10.1.2.3", "192.168.0.1", "http://[::1]/", "ftp://example.com", "https://user:pw@example.com", "printer.local", "intranet"]) {
      expect(parseCheckTarget(bad), bad).toBeNull();
    }
  });
});
