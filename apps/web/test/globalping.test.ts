import { describe, expect, it } from "vite-plus/test";
import {
  assessPing,
  assessTrace,
  formatMs,
  locationsFor,
  parseArgs,
  pathNetworks,
  placeOf,
  sortByLatency,
  WORLD,
  type Hop,
  type Measurement,
  type MtrResult,
  type PingResult,
  type Probe,
} from "../src/lib/globalping";
import { zhHant } from "../src/lib/i18n/zh-Hant";

const probe = (city: string, country: string, asn = 64500): Probe => ({ continent: "AS", country, city, asn, network: "Example Net" });
const ping = (avg: number | null, loss = 0, status: PingResult["status"] = "finished"): PingResult => ({
  status,
  resolvedAddress: "203.0.113.42",
  stats: { min: avg, avg, max: avg, loss: avg == null ? 100 : loss },
  timings: avg == null ? [] : [{ rtt: avg }, { rtt: avg + 1 }],
});
const hop = (addr: string | null, asn: number[], avg: number | null, loss = 0): Hop => ({
  asn,
  resolvedAddress: addr,
  resolvedHostname: addr,
  stats: { min: avg, avg, max: avg, loss: addr ? loss : 100 },
});

describe("gping arguments", () => {
  it("defaults to no target and no places", () => {
    expect(parseArgs([])).toEqual({ target: null, from: [] });
  });
  it("reads a target, and cuts a URL to its host", () => {
    expect(parseArgs(["1.1.1.1"])).toEqual({ target: "1.1.1.1", from: [] });
    expect(parseArgs(["https://example.com/path"])).toEqual({ target: "example.com", from: [] });
  });
  it("splits places after from on commas", () => {
    expect(parseArgs(["example.com", "from", "Tokyo,", "DE"])).toEqual({ target: "example.com", from: ["Tokyo", "DE"] });
    expect(parseArgs(["FROM", "North", "America"])).toEqual({ target: null, from: ["North America"] });
  });
  it("rejects something that is not a host", () => {
    expect(parseArgs(["not a host!"])).toEqual({ error: "target", input: "not a host!" });
  });
  it("tells a local address from a typo", () => {
    expect(parseArgs(["192.168.1.1"])).toEqual({ error: "private", input: "192.168.1.1" });
    expect(parseArgs(["printer.local"])).toEqual({ error: "private", input: "printer.local" });
    expect(parseArgs(["[::1]"])).toEqual({ error: "private", input: "[::1]" });
  });
  it("shares probes between places", () => {
    expect(locationsFor([], WORLD, 6)).toBe(WORLD);
    expect(locationsFor(["Tokyo"], WORLD, 6)).toEqual([{ magic: "Tokyo", limit: 6 }]);
    expect(locationsFor(["JP", "DE"], WORLD, 6)).toEqual([
      { magic: "JP", limit: 1 },
      { magic: "DE", limit: 1 },
    ]);
  });
  it("asks for nine probes around the world by default", () => {
    expect(WORLD.reduce((n, l) => n + l.limit, 0)).toBe(9);
  });
});

describe("gping verdicts", () => {
  const results: Measurement<PingResult>["results"] = [
    { probe: probe("Frankfurt", "DE"), result: ping(180) },
    { probe: probe("Tokyo", "JP"), result: ping(32, 25) },
    { probe: probe("Lagos", "NG"), result: ping(null) },
    { probe: probe("Sydney", "AU"), result: ping(null, 0, "in-progress") },
  ];

  it("sorts fastest first, unfinished last", () => {
    expect(sortByLatency(results).map((r) => r.probe.city)).toEqual(["Tokyo", "Frankfurt", "Lagos", "Sydney"]);
    expect(placeOf(probe("", "DE"))).toBe("DE");
    expect([formatMs(0.42), formatMs(5.66), formatMs(21.4)]).toEqual(["0.4 ms", "5.7 ms", "21 ms"]);
  });
  it("names the nearest and farthest, loss and silence", () => {
    const f = assessPing(results);
    expect(f[0]).toEqual({ tone: "info", text: "closest Tokyo, JP 32 ms, farthest Frankfurt, DE 180 ms" });
    expect(f[1]?.tone).toBe("warn");
    expect(f[1]?.text).toContain("Tokyo, JP");
    expect(f[2]?.text).toBe("1 of 3 probes got no reply");
  });
  it("says when nothing replied, or nothing finished", () => {
    expect(assessPing([{ probe: probe("Lagos", "NG"), result: ping(null) }])[0]?.text).toContain("drops pings");
    expect(assessPing([])[0]?.text).toContain("no probe finished");
  });
  it("speaks other languages", () => {
    expect(assessPing(results, zhHant.gping.verdicts)[0]?.text).toBe("最近 Tokyo, JP 32 ms，最遠 Frankfurt, DE 180 ms");
  });
});

describe("trace verdicts", () => {
  const hops = [
    hop("192.168.1.1", [], 1),
    hop(null, [], null),
    hop("198.51.100.1", [64500], 8),
    hop("198.51.100.9", [64500], 9),
    hop("203.0.113.1", [64501, 64502], 20),
    hop("203.0.113.42", [64502], 22),
  ];
  const done: MtrResult = { status: "finished", resolvedAddress: "203.0.113.42", hops };

  it("lists each network once, in order", () => {
    expect(pathNetworks(hops)).toEqual([64500, 64501, 64502]);
  });
  it("says it got there, through which networks", () => {
    const f = assessTrace(done, "203.0.113.42");
    expect(f[0]).toEqual({ tone: "ok", text: "reached in 6 hops, 22 ms" });
    expect(f[1]?.text).toBe("networks crossed: AS64500 → AS64501 → AS64502");
    expect(f[2]?.tone).toBe("dim");
  });
  it("names the last hop that answered when it stops short", () => {
    const short: MtrResult = { ...done, hops: [...hops.slice(0, 4), hop(null, [], null), hop(null, [], null)] };
    expect(assessTrace(short, "203.0.113.42")[0]).toEqual({ tone: "warn", text: expect.stringContaining("hop 4") });
  });
  it("fails cleanly", () => {
    expect(assessTrace({ status: "failed" }, "x")[0]?.tone).toBe("warn");
    expect(assessTrace(done, "203.0.113.42", zhHant.trace.verdicts)[0]?.text).toBe("經過 6 跳抵達，22 ms");
  });
});
