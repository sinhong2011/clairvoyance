import type { Connection } from "@clairvoyance/core";
import { describe, expect, it } from "vite-plus/test";
import { fetchRows, fetchText, HIDDEN_IP, LOGO, LOGO_WIDTH, parseAgent, parseFetchArgs, textWidth, type FetchInput } from "../src/lib/fetch";
import { zhHant } from "../src/lib/i18n/zh-Hant";

const connection = {
  ip: "203.0.113.42",
  family: 4,
  location: { country: "JP", region: "Osaka", city: "Osaka", postalCode: null, continent: "AS", latitude: null, longitude: null, timezone: "Asia/Tokyo", eu: false },
  network: { asn: 64500, organization: "Example Net" },
  edge: { colo: "KIX", httpProtocol: "HTTP/2", tlsVersion: "TLSv1.3", tlsCipher: null, tcpRtt: 12, quicRtt: null, deliveryRateBps: null },
  tls: { keyExchange: "X25519MLKEM768", postQuantum: true, ciphersSha1: null, extensionsSha1: null, helloLength: null },
} as unknown as Connection;

const input = (over: Partial<FetchInput> = {}): FetchInput => ({
  connection,
  v4: "203.0.113.42",
  v6: "none",
  agent: { browser: "Chrome 143", os: "macOS" },
  browserTimezone: "Asia/Tokyo",
  languages: ["en-US", "ja"],
  screen: "1512×982 @2x",
  cores: 10,
  memoryGb: 8,
  gpu: "Apple M1 Pro",
  browserId: "e2127976302aae62",
  theme: "Ashlar",
  font: "Maple Mono 13px",
  uptimeSeconds: 185,
  commands: 4,
  warp: false,
  locale: "en",
  hideIp: false,
  ...over,
});

const value = (rows: ReturnType<typeof fetchRows>, label: string) => rows.find((r) => r.label === label);

describe("user agents", () => {
  const cases: Array<[string, number, string | null, string | null]> = [
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", 0, "Chrome 143", "macOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0", 0, "Edge 143", "Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0", 0, "Firefox 146", "Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1", 5, "Safari 18.2", "iOS 18.2"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", 5, "Safari 26.0", "iPadOS"],
    ["Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", 5, "Samsung Internet 28", "Android 15"],
    ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", 0, "Chrome 143", "Linux"],
  ];
  it.each(cases)("%s", (ua, touch, browser, os) => {
    expect(parseAgent(ua, touch)).toEqual({ browser, os });
  });
  it("copes with nothing", () => {
    expect(parseAgent(null)).toEqual({ browser: null, os: null });
  });
});

describe("fetch rows", () => {
  it("says what it knows, once", () => {
    const rows = fetchRows(input());
    expect(value(rows, "IP")?.value).toBe("203.0.113.42 (IPv4)");
    expect(value(rows, "Stack")?.value).toBe("IPv4 only");
    expect(value(rows, "Network")?.value).toBe("Example Net · AS64500");
    // City and region are both Osaka: said once.
    expect(value(rows, "Location")?.value).toBe("🇯🇵 Osaka, Japan");
    expect(value(rows, "Edge")?.value).toBe("KIX · HTTP/2 · 12 ms");
    expect(value(rows, "TLS")).toEqual({ label: "TLS", value: "TLSv1.3 · X25519MLKEM768 (post-quantum)", tone: "ok" });
    expect(value(rows, "Hardware")?.value).toBe("10 cores · 8 GB");
    expect(value(rows, "Browser ID")?.value).toBe("e212 7976 302a ae62");
    expect(value(rows, "Uptime")?.value).toBe("3 min · 4 commands");
  });
  it("flags a time zone that disagrees with the IP", () => {
    const tz = value(fetchRows(input({ browserTimezone: "Asia/Taipei" })), "Time zone");
    expect(tz).toEqual({ label: "Time zone", value: "Asia/Tokyo · browser Asia/Taipei", tone: "warn" });
  });
  it("leaves out what it does not know, and says what is still testing", () => {
    const rows = fetchRows(input({ gpu: null, browserId: null, cores: null, memoryGb: null, v6: null }));
    expect(value(rows, "GPU")).toBeUndefined();
    expect(value(rows, "Hardware")).toBeUndefined();
    expect(value(rows, "Stack")).toEqual({ label: "Stack", value: "testing…", tone: "dim" });
  });
  it("hides addresses on request and marks WARP", () => {
    const rows = fetchRows(input({ hideIp: true, warp: true }));
    expect(value(rows, "IP")?.value).toBe(`${HIDDEN_IP} (IPv4)`);
    expect(JSON.stringify(rows)).not.toContain("203.0.113.42");
    expect(value(rows, "Network")?.value).toContain("WARP");
  });
  it("speaks other languages, country names included", () => {
    const rows = fetchRows(input({ locale: "zh-Hant", v6: "2001:db8::1" }), zhHant.fetch);
    expect(value(rows, "位置")?.value).toBe("🇯🇵 Osaka, 日本");
    expect(value(rows, "協定")?.value).toBe("IPv4 + IPv6");
    expect(value(rows, "開啟時間")?.value).toBe("3 分鐘 · 4 個指令");
  });
});

describe("fetch as text", () => {
  it("draws a logo of even width", () => {
    expect(LOGO_WIDTH).toBe(21);
    for (const line of LOGO) {
      const w = line.reduce((n, p) => n + [...p.text].length, 0);
      expect(w).toBeLessThanOrEqual(LOGO_WIDTH);
    }
  });
  it("measures wide characters", () => {
    expect(textWidth("IP")).toBe(2);
    expect(textWidth("瀏覽器")).toBe(6);
    expect(textWidth("브라우저")).toBe(8);
  });
  it("puts the logo beside aligned rows", () => {
    const rows = fetchRows(input(), zhHant.fetch);
    const lines = fetchText("visitor@kix", rows).split("\n");
    expect(lines[0]).toMatch(/^ {5}▄▄▀▀▀▀▀▀▀▄▄ +visitor@kix$/);
    expect(lines[1]).toContain("───────────");
    // Every value starts in the same column, CJK labels counted double.
    const columns = rows.map((r, i) => textWidth(lines[i + 2]!.slice(0, lines[i + 2]!.lastIndexOf(r.value))));
    expect(new Set(columns).size).toBe(1);
  });
  it("reads its flags", () => {
    expect(parseFetchArgs([])).toEqual({ hideIp: false, copy: false });
    expect(parseFetchArgs(["--no-ip", "-c"])).toEqual({ hideIp: true, copy: true });
    expect(parseFetchArgs(["--bogus"])).toEqual({ error: "--bogus" });
  });
});
