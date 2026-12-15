// DNS leak test. The browser looks up a random, never-seen hostname; the
// lookup reaches that domain's authoritative servers from whichever resolver
// this machine uses, and the test service reports the resolver addresses it
// saw. A Worker cannot run an authoritative DNS server (no UDP listener), so
// this uses two public test services that allow cross-origin reads.

import type { Connection } from "@clairvoyance/core";
import type { Finding } from "./findings";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["privacy"]["verdicts"];

export type Resolver = {
  ip: string;
  country: string | null;
  countryName: string | null;
  city: string | null;
  isp: string | null;
  /** Which services saw it. */
  seenBy: string[];
};

export type DnsLeakResult = {
  resolvers: Resolver[];
  lookups: number;
  failed: number;
  ms: number;
};

const hex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Surfshark: { "<ip>": { IP, ISP, Country, CountryCode, City } }. */
export function parseSurfshark(body: unknown): Resolver[] {
  if (!body || typeof body !== "object") return [];
  return Object.entries(body as Record<string, Record<string, unknown>>).flatMap(([key, v]) => {
    const ip = str(v?.IP) ?? key;
    if (!ip || !v || typeof v !== "object") return [];
    return [{ ip, country: str(v.CountryCode), countryName: str(v.Country), city: str(v.City), isp: str(v.ISP), seenBy: ["surfshark"] }];
  });
}

/** ipleak.net: { session, ip: { "<ip>": <count> } }. */
export function parseIpleak(body: unknown): Resolver[] {
  const ips = (body as { ip?: unknown } | null)?.ip;
  if (!ips || typeof ips !== "object") return [];
  return Object.keys(ips).map((ip) => ({ ip, country: null, countryName: null, city: null, isp: null, seenBy: ["ipleak"] }));
}

/** One resolver per address, keeping the most detailed record and every source. */
export function mergeResolvers(lists: Resolver[][]): Resolver[] {
  const byIp = new Map<string, Resolver>();
  for (const r of lists.flat()) {
    const prev = byIp.get(r.ip);
    if (!prev) {
      byIp.set(r.ip, { ...r });
      continue;
    }
    byIp.set(r.ip, {
      ip: r.ip,
      country: prev.country ?? r.country,
      countryName: prev.countryName ?? r.countryName,
      city: prev.city ?? r.city,
      isp: prev.isp ?? r.isp,
      seenBy: [...new Set([...prev.seenBy, ...r.seenBy])],
    });
  }
  return [...byIp.values()].sort((a, b) => (a.isp ?? "~").localeCompare(b.isp ?? "~") || a.ip.localeCompare(b.ip));
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(8000);
  const res = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const LOOKUPS: Array<{ name: string; url: () => string; parse: (b: unknown) => Resolver[] }> = [
  { name: "surfshark", url: () => `https://${crypto.randomUUID()}.ipv4.surfsharkdns.com/`, parse: parseSurfshark },
  { name: "ipleak", url: () => `https://${hex(20)}.ipleak.net/dnsdetection/`, parse: parseIpleak },
];

/** Several lookups through each service at once: a machine can rotate between resolvers. */
export async function dnsLeakTest(signal?: AbortSignal, rounds = 3): Promise<DnsLeakResult> {
  const started = performance.now();
  const jobs = LOOKUPS.flatMap((l) => Array.from({ length: rounds }, () => getJson(l.url(), signal).then(l.parse)));
  const settled = await Promise.allSettled(jobs);
  signal?.throwIfAborted();
  const ok = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  if (!ok.length) {
    const first = settled.find((s): s is PromiseRejectedResult => s.status === "rejected");
    throw first?.reason instanceof Error ? first.reason : new Error("no test service answered");
  }
  return {
    resolvers: mergeResolvers(ok),
    lookups: jobs.length,
    failed: jobs.length - ok.length,
    ms: Math.round(performance.now() - started),
  };
}

const PUBLIC_RESOLVERS: Array<[RegExp, string]> = [
  [/cloudflare/i, "Cloudflare 1.1.1.1"],
  [/google/i, "Google Public DNS"],
  [/quad9|woodynet|packet clearing/i, "Quad9"],
  [/opendns|cisco/i, "Cisco OpenDNS"],
  [/nextdns/i, "NextDNS"],
  [/adguard/i, "AdGuard DNS"],
  [/control ?d|windscribe/i, "Control D"],
  [/mullvad/i, "Mullvad DNS"],
];

export function publicResolverName(isp: string | null): string | null {
  if (!isp) return null;
  return PUBLIC_RESOLVERS.find(([re]) => re.test(isp))?.[1] ?? null;
}

/** "Chunghwa Telecom Co., Ltd." and "CHUNGHWA TELECOM" are the same operator. */
const operatorKey = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["inc", "ltd", "llc", "corp", "co", "the", "communications", "telecom", "network", "networks"].includes(w))[0] ?? s.toLowerCase();

/** What the resolvers mean, in the language of `v`; `and` joins two names. */
export function assessDns(
  result: DnsLeakResult,
  connection: Connection | null,
  v: Verdicts = en.privacy.verdicts,
  and: string = en.findings.and,
): Finding[] {
  const out: Finding[] = [];
  const rs = result.resolvers;
  if (!rs.length) return [{ tone: "warn", text: v.dnsEmpty }];

  const named = [...new Set(rs.map((r) => publicResolverName(r.isp)).filter((n): n is string => !!n))];
  if (named.length) out.push({ tone: "info", text: v.dnsPublic(named.join(and)) });

  const myCountry = connection?.location.country ?? null;
  const myOrg = connection?.network.organization ?? null;
  const elsewhere = rs.filter((r) => r.country && myCountry && r.country !== myCountry);
  const sameOrg = myOrg ? rs.filter((r) => r.isp && operatorKey(r.isp) === operatorKey(myOrg)) : [];

  if (elsewhere.length && myCountry) {
    const where = [...new Set(elsewhere.map((r) => r.country))].join(", ");
    const anycast = elsewhere.every((r) => publicResolverName(r.isp));
    out.push(anycast ? { tone: "info", text: v.dnsAnycast(where, myCountry) } : { tone: "warn", text: v.dnsAbroad(where, myCountry) });
  } else if (myCountry && rs.some((r) => r.country)) {
    out.push({ tone: "ok", text: v.dnsSameCountry(myCountry) });
  }
  if (sameOrg.length && myOrg) out.push({ tone: "ok", text: v.dnsSameNetwork(myOrg) });
  if (rs.length > 4) out.push({ tone: "dim", text: v.dnsMany(rs.length) });
  return out;
}
