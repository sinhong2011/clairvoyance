import { describe, expect, it } from "vite-plus/test";
import { formatBytes } from "../src/lib/format";
import { zhHant } from "../src/lib/i18n/zh-Hant";
import { assessReach, GROUPS, hostOf, SITES, type ReachOutcome, type ReachSite } from "../src/lib/reach";
import { assessSpeed, FULL, jitter, nextSize, percentile, QUICK, summarizeSpeed, throughput, type SpeedSummary, type Transfer } from "../src/lib/speed";

const tr = (mbps: number, ms: number): Transfer => ({ bytes: Math.round((mbps * 1e6 * ms) / 8000), ms, bps: mbps * 1e6 });

describe("speed numbers", () => {
  it("interpolates percentiles", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([5], 0.9)).toBe(5);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([10, 0, 5], 1)).toBe(10);
    expect(percentile([0, 10], 0.9)).toBeCloseTo(9);
  });
  it("measures jitter as the mean step between samples", () => {
    expect(jitter([10])).toBeNull();
    expect(jitter([10, 12, 10, 14])).toBeCloseTo((2 + 2 + 4) / 3);
  });
  it("takes the 90th percentile of transfers long enough to time", () => {
    // The 5 Mbps one was too short to count: connection overhead, not the line.
    expect(throughput([tr(5, 40), tr(90, 400), tr(100, 800), tr(110, 1200)])).toBeCloseTo(108e6);
    expect(throughput([tr(2, 40), tr(3, 60)])).toBe(3e6);
    expect(throughput([])).toBeNull();
  });
  it("grows the file while transfers finish quickly", () => {
    expect(nextSize(FULL.downloadSizes, 1e5, 30)).toBe(1e6);
    expect(nextSize(FULL.downloadSizes, 1e7, 3000)).toBe(1e7);
    expect(nextSize(FULL.downloadSizes, 1e8, 100)).toBe(1e8);
  });
  it("keeps the quick plan small", () => {
    expect(Math.max(...QUICK.downloadSizes)).toBeLessThanOrEqual(1e7);
    expect(QUICK.downloadCap + QUICK.uploadCap).toBeLessThanOrEqual(4e7);
  });
  it("summarizes a run", () => {
    const s = summarizeSpeed({ latency: [10, 12, 11], loaded: [40, 60, 50], download: [tr(200, 900)], upload: [tr(40, 700)] });
    expect(s).toMatchObject({ latency: 11, loaded: 50, download: 200e6, upload: 40e6 });
    expect(s.jitter).toBeCloseTo(1.5);
    expect(formatBytes(142_400_000)).toBe("142 MB");
    expect(formatBytes(980_000)).toBe("980 kB");
  });
});

describe("assessSpeed", () => {
  const base: SpeedSummary = { latency: 12, jitter: 2, loaded: 20, download: 300e6, upload: 50e6 };
  const tones = (s: SpeedSummary) => assessSpeed(s).map((f) => f.tone);

  it("calls a fast, steady line good for everything", () => {
    expect(tones(base)).toEqual(["ok", "ok", "ok", "ok"]);
  });
  it("says what a slow line cannot do", () => {
    const f = assessSpeed({ ...base, download: 3e6, upload: 1e6 });
    expect(f[0]).toMatchObject({ tone: "warn", text: expect.stringContaining("5 Mbps") });
    expect(f[1]).toMatchObject({ tone: "warn", text: expect.stringContaining("3 Mbps") });
  });
  it("tells gaming latency apart", () => {
    expect(assessSpeed({ ...base, latency: 70, jitter: 8 })[2]!.tone).toBe("info");
    expect(assessSpeed({ ...base, latency: 180, jitter: 40 })[2]!.tone).toBe("warn");
  });
  it("flags bufferbloat by how much latency rises under load", () => {
    expect(assessSpeed({ ...base, loaded: 200 })[3]).toMatchObject({ tone: "warn", text: expect.stringContaining("188 ms") });
    expect(assessSpeed({ ...base, loaded: 60 })[3]!.tone).toBe("info");
  });
  it("speaks the language it is given", () => {
    expect(assessSpeed(base, zhHant.speed.verdicts)[0]!.text).toContain("4K");
    expect(assessSpeed({ ...base, loaded: 200 }, zhHant.speed.verdicts)[3]!.text).toContain("188 ms");
  });
  it("skips what was not measured", () => {
    expect(assessSpeed({ latency: null, jitter: null, loaded: null, download: null, upload: null })).toEqual([]);
  });
});

describe("reach", () => {
  const run = (fail: (s: ReachSite) => boolean, ms = 120) =>
    SITES.map((site) => ({ site, outcome: (fail(site) ? { ok: false, error: "unreachable" } : { ok: true, ms }) as ReachOutcome }));

  it("lists every group and a clean host", () => {
    expect(new Set(SITES.map((s) => s.group))).toEqual(new Set(GROUPS));
    expect(hostOf(SITES[0]!)).toBe("google.com");
    expect(new Set(SITES.map((s) => s.name)).size).toBe(SITES.length);
  });
  it("says all answered", () => {
    expect(assessReach(run(() => false))).toEqual([{ tone: "ok", text: `all ${SITES.length} sites answered` }]);
  });
  it("names the sites that failed", () => {
    const f = assessReach(run((s) => s.name === "Facebook" || s.name === "X"));
    expect(f[0]).toMatchObject({ tone: "warn" });
    expect(f[0]!.text).toContain("X, Facebook");
  });
  it("recognises the Great Firewall", () => {
    const f = assessReach(run((s) => s.group !== "cn" && s.name !== "Claude"));
    expect(f[0]!.text).toContain("Great Firewall");
  });
  it("does not call it the firewall when Chinese sites fail too", () => {
    expect(assessReach(run(() => true))).toEqual([{ tone: "warn", text: expect.stringContaining("offline") }]);
    expect(assessReach(run((s) => s.group !== "web"))[0]!.text).not.toContain("Great Firewall");
  });
  it("marks slow connections", () => {
    const f = assessReach(run(() => false, 2000));
    expect(f[1]).toMatchObject({ tone: "info", text: expect.stringContaining("Google") });
  });
});
