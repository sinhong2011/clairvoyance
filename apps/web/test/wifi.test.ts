import { describe, expect, it } from "vite-plus/test";
import { en } from "../src/lib/i18n/en";
import { ja } from "../src/lib/i18n/ja";
import { ko } from "../src/lib/i18n/ko";
import { zhHans } from "../src/lib/i18n/zh-Hans";
import { zhHant } from "../src/lib/i18n/zh-Hant";
import {
  ALPHABET,
  assessQuality,
  classifyReach,
  entropyBits,
  generatePassword,
  gradeQuality,
  isTrace,
  parseMinutes,
  parsePassLength,
  parseQrArgs,
  readLinkHints,
  strengthOf,
  summarizeQuality,
  wifiPayload,
} from "../src/lib/wifi";

const steady = Array.from({ length: 30 }, (_, i) => 20 + (i % 3));

describe("summarizeQuality", () => {
  it("counts lost probes and ignores them in the latency numbers", () => {
    const q = summarizeQuality([10, null, 30, 20]);
    expect(q.sent).toBe(4);
    expect(q.received).toBe(3);
    expect(q.loss).toBe(25);
    expect(q.median).toBe(20);
    expect(q.min).toBe(10);
    expect(q.max).toBe(30);
  });
  it("is all loss when nothing answered", () => {
    const q = summarizeQuality([null, null, null]);
    expect(q.loss).toBe(100);
    expect(q.median).toBeNull();
    expect(gradeQuality(q)).toBeNull();
  });
});

describe("gradeQuality", () => {
  it("gives a steady, fast link an A", () => {
    expect(gradeQuality(summarizeQuality(steady))).toBe("A");
  });
  it("is the worst of latency, jitter and loss", () => {
    // Fast and steady, but 2 of 30 probes lost (6.7%).
    const lossy = steady.map((v, i) => (i % 15 === 0 ? null : v));
    expect(gradeQuality(summarizeQuality(lossy))).toBe("D");
    // Lossless, but the delay swings between 20 and 120 ms.
    const swinging = steady.map((_, i) => (i % 2 ? 120 : 20));
    expect(gradeQuality(summarizeQuality(swinging))).toBe("F");
  });
});

describe("assessQuality", () => {
  it("says a steady link is fine", () => {
    const f = assessQuality(summarizeQuality(steady));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tone: "ok", text: en.wifi.verdicts.good });
  });
  it("names what is wrong in the user's language", () => {
    const lossy = steady.map((v, i) => (i % 5 === 0 ? null : v));
    const texts = assessQuality(summarizeQuality(lossy), zhHant.wifi.verdicts).map((x) => x.text);
    expect(texts.some((t) => t.startsWith("20% 的探測遺失"))).toBe(true);
  });
  it("reports an unreachable edge", () => {
    expect(assessQuality(summarizeQuality([null, null]))[0]).toMatchObject({ tone: "warn", text: en.wifi.verdicts.unreachable });
  });
  it("flags rare spikes that the median hides", () => {
    const spiky = [...Array.from({ length: 27 }, () => 20), 400, 500, 600];
    expect(assessQuality(summarizeQuality(spiky)).some((x) => x.text.includes("slowest 5%"))).toBe(true);
  });
});

describe("readLinkHints", () => {
  it("reads what Chrome reports", () => {
    expect(readLinkHints({ connection: { type: "wifi", effectiveType: "4g", downlink: 10, rtt: 50, saveData: false }, onLine: true })).toEqual({
      type: "wifi",
      effective: "4g",
      downlink: 10,
      rtt: 50,
      saveData: false,
      online: true,
    });
  });
  it("copes with browsers that report nothing", () => {
    expect(readLinkHints({})).toEqual({ type: null, effective: null, downlink: null, rtt: null, saveData: false, online: true });
  });
});

describe("wifiPayload", () => {
  it("builds the string phone cameras read", () => {
    expect(wifiPayload("Home", "pass1234", "WPA", false)).toBe("WIFI:T:WPA;S:Home;P:pass1234;;");
  });
  it("escapes the characters the format reserves", () => {
    expect(wifiPayload('a;b,c:d"e\\f', "p;w", "WPA", false)).toBe('WIFI:T:WPA;S:a\\;b\\,c\\:d\\"e\\\\f;P:p\\;w;;');
  });
  it("leaves the password out of an open network and marks a hidden one", () => {
    expect(wifiPayload("Cafe", "ignored", "nopass", true)).toBe("WIFI:T:nopass;S:Cafe;H:true;;");
  });
});

describe("parseQrArgs", () => {
  it("takes a name and a password", () => {
    expect(parseQrArgs(["Home Wi-Fi", "s3cret"])).toEqual({ ssid: "Home Wi-Fi", password: "s3cret", security: "WPA", hidden: false });
  });
  it("treats a name alone as an open network", () => {
    expect(parseQrArgs(["Cafe"])).toMatchObject({ security: "nopass", password: "" });
  });
  it("reads its flags anywhere", () => {
    expect(parseQrArgs(["--hidden", "Lab", "x", "--wep"])).toEqual({ ssid: "Lab", password: "x", security: "WEP", hidden: true });
  });
  it("refuses no name and too many words", () => {
    expect(parseQrArgs([])).toBeNull();
    expect(parseQrArgs(["a", "b", "c"])).toBeNull();
  });
});

describe("passwords", () => {
  it("makes the length asked for, from the alphabet only", () => {
    const p = generatePassword(40);
    expect(p).toHaveLength(40);
    expect([...p].every((c) => ALPHABET.includes(c))).toBe(true);
  });
  it("never uses look-alike characters", () => {
    expect(ALPHABET).not.toMatch(/[0O1lI]/);
  });
  it("does not favour the first characters of the alphabet", () => {
    // Bytes at or above the cut-off are discarded rather than wrapped.
    const limit = 256 - (256 % ALPHABET.length);
    const p = generatePassword(ALPHABET.length, () => Uint8Array.from([255, limit, ...Array.from({ length: ALPHABET.length * 2 }, (_, i) => i)]));
    expect(p).toBe(ALPHABET);
  });
  it("rates strength by entropy", () => {
    expect(entropyBits(16)).toBeGreaterThan(90);
    expect(strengthOf(entropyBits(8))).toBe("fair");
    expect(strengthOf(entropyBits(16))).toBe("excellent");
    expect(strengthOf(30)).toBe("weak");
  });
  it("clamps the length to what WPA allows", () => {
    expect(parsePassLength(undefined)).toBe(16);
    expect(parsePassLength("3")).toBe(8);
    expect(parsePassLength("200")).toBe(63);
    expect(parsePassLength("x")).toBeNull();
  });
});

describe("reachability", () => {
  it("tells a trace from a login page", () => {
    expect(isTrace("fl=1f1\nh=speed.cloudflare.com\nip=1.2.3.4\n")).toBe(true);
    expect(isTrace("<html><body>Please sign in</body></html>")).toBe(false);
  });
  it("classifies the checks", () => {
    expect(classifyReach([true, true])).toBe("online");
    expect(classifyReach([true, false])).toBe("partial");
    expect(classifyReach([false, false])).toBe("offline");
  });
});

describe("parseMinutes", () => {
  it("defaults to one minute and caps at ten", () => {
    expect(parseMinutes(undefined)).toBe(1);
    expect(parseMinutes("3")).toBe(3);
    expect(parseMinutes("99")).toBe(10);
    expect(parseMinutes("0")).toBeNull();
    expect(parseMinutes("x")).toBeNull();
  });
});

describe("wifi catalogs", () => {
  it("fill every verdict in every language", () => {
    for (const m of [en, ja, ko, zhHans, zhHant]) {
      const v = m.wifi.verdicts;
      expect(v.lossy("5").length).toBeGreaterThan(0);
      expect(v.jittery(30)).toContain("30");
      expect(v.slow(200)).toContain("200");
      expect(v.spikes(500)).toContain("500");
      expect(m.wifi.lost(2, 30)).toContain("30");
      expect(m.wifi.pass.then("wifi qr x")).toContain("wifi qr x");
    }
  });
});
