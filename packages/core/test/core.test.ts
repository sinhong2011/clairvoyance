import { describe, expect, it } from "vite-plus/test";
import { describeConnection, ipFamily, isIPv6, parseLookupTarget } from "../src/index.ts";

describe("ipFamily", () => {
  it.each([
    ["1.1.1.1", 4],
    ["255.255.255.255", 4],
    ["256.1.1.1", null],
    ["2606:4700:4700::1111", 6],
    ["::1", 6],
    ["::ffff:192.0.2.1", 6],
    ["1:2:3:4:5:6:7:8", 6],
    ["1:2:3:4:5:6:7:8:9", null],
    ["1::2::3", null],
    ["example.com", null],
  ])("%s → %s", (ip, family) => {
    expect(ipFamily(ip)).toBe(family);
  });

  it("rejects hex groups that are too long", () => {
    expect(isIPv6("12345::1")).toBe(false);
  });
});

describe("parseLookupTarget", () => {
  it("reads addresses, AS numbers and domains", () => {
    expect(parseLookupTarget(" 8.8.8.8 ")).toEqual({ kind: "ip", value: "8.8.8.8", family: 4 });
    expect(parseLookupTarget("[2001:DB8::1]")).toEqual({ kind: "ip", value: "2001:db8::1", family: 6 });
    expect(parseLookupTarget("AS13335")).toEqual({ kind: "asn", value: 13335 });
    expect(parseLookupTarget("13335")).toEqual({ kind: "asn", value: 13335 });
    expect(parseLookupTarget("https://Example.COM/path")).toEqual({ kind: "domain", value: "example.com" });
    expect(parseLookupTarget("sub.example.co.uk.")).toEqual({ kind: "domain", value: "sub.example.co.uk" });
  });

  it("refuses junk", () => {
    expect(parseLookupTarget("")).toBeNull();
    expect(parseLookupTarget("not a host")).toBeNull();
    expect(parseLookupTarget("localhost")).toBeNull();
    expect(parseLookupTarget("AS0")).toBeNull();
    expect(parseLookupTarget("-bad.com")).toBeNull();
  });
});

describe("describeConnection", () => {
  it("maps request.cf and headers", () => {
    const req = new Request("https://x.test/", {
      headers: { "cf-connecting-ip": "203.0.113.9", "user-agent": "curl/8", "accept-language": "zh-TW" },
    });
    const c = describeConnection(req, {
      asn: 4826,
      asOrganization: "Example Net",
      country: "TW",
      city: "Taipei",
      latitude: "25.05",
      longitude: "121.53",
      timezone: "Asia/Taipei",
      colo: "TPE",
      httpProtocol: "HTTP/3",
      tlsVersion: "TLSv1.3",
      clientTcpRtt: 0,
      isEUCountry: "0",
    });
    expect(c.ip).toBe("203.0.113.9");
    expect(c.family).toBe(4);
    expect(c.network).toEqual({ asn: 4826, organization: "Example Net" });
    expect(c.location.latitude).toBe(25.05);
    expect(c.location.eu).toBe(false);
    expect(c.edge.colo).toBe("TPE");
    // 0 means "not measured" (QUIC), not a 0 ms round trip.
    expect(c.edge.tcpRtt).toBeNull();
    expect(c.client.userAgent).toBe("curl/8");
  });

  it("survives a request with no cf object", () => {
    const c = describeConnection(new Request("https://x.test/"), undefined);
    expect(c.ip).toBe("");
    expect(c.family).toBeNull();
    expect(c.location.country).toBeNull();
  });
});
