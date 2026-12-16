// Relays that hand out a different exit address per connection, so two
// requests from one browser can leave from two addresses without anything
// leaking. iCloud Private Relay is the common case: Safari on Apple devices.

/**
 * The networks that hold every iCloud Private Relay exit address, as listed in
 * https://mask-api.icloud.com/egress-ip-ranges.csv (December 2026: 285,219
 * ranges, all inside these). The relay's partners operate them: Akamai, Fastly
 * and Cloudflare, whose 104.28.0.0/16 also carries WARP. All of them are
 * privacy-relay exits, so membership is enough to tell a relay from a leak.
 */
export const RELAY_EGRESS = [
  "104.28.0.0/16",
  "140.248.0.0/16",
  "146.75.0.0/16",
  "172.224.0.0/16",
  "172.225.0.0/16",
  "172.226.0.0/16",
  "2606:54c0::/32",
  "2606:54c3::/32",
  "2a02:26f7::/32",
  "2a04:4e41::/32",
  "2a09:bac2::/32",
  "2a09:bac3::/32",
];

type Parsed = { v: 4 | 6; n: bigint };

/** An IPv4 or IPv6 address as a number, or null. IPv4-mapped IPv6 counts as IPv4. */
export function parseIp(ip: string): Parsed | null {
  let s = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped) s = mapped[1]!;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) {
    const parts = s.split(".").map(Number);
    if (parts.some((p) => p > 255)) return null;
    return { v: 4, n: parts.reduce((acc, p) => (acc << 8n) | BigInt(p), 0n) };
  }
  if (!s.includes(":") || s.split("::").length > 2) return null;
  const [head, tail] = s.includes("::") ? s.split("::") : [s, null];
  const group = (part: string | null | undefined) => (part ? part.split(":") : []);
  const left = group(head);
  const right = group(tail);
  const missing = 8 - left.length - right.length;
  if (tail === null ? missing !== 0 : missing < 1) return null;
  const groups = [...left, ...Array<string>(tail === null ? 0 : missing).fill("0"), ...right];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return { v: 6, n: groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n) };
}

const bits = (v: 4 | 6) => (v === 4 ? 32 : 128);

type Range = { v: 4 | 6; prefix: bigint; shift: bigint };

function parseRange(cidr: string): Range | null {
  const [base, len] = cidr.split("/");
  const b = parseIp(base!);
  if (!b) return null;
  const shift = BigInt(bits(b.v) - Number(len));
  return { v: b.v, prefix: b.n >> shift, shift };
}

const contains = (r: Range, a: Parsed) => a.v === r.v && a.n >> r.shift === r.prefix;

/** Whether `ip` lies inside `cidr`. */
export function inRange(ip: string, cidr: string): boolean {
  const a = parseIp(ip);
  const r = parseRange(cidr);
  return !!a && !!r && contains(r, a);
}

const relayRanges = RELAY_EGRESS.map(parseRange).filter((r): r is Range => !!r);

/** An exit address of iCloud Private Relay or a relay that shares its networks. */
export function isRelayEgress(ip: string | null | undefined): boolean {
  const a = ip ? parseIp(ip) : null;
  return !!a && relayRanges.some((r) => contains(r, a));
}

/**
 * Whether two addresses sit in one provider's block: the same IPv4 /24 or IPv6
 * /48. Exits of one VPN or relay often differ only in the last digits.
 */
export function sameNetwork(a: string, b: string): boolean {
  const x = parseIp(a);
  const y = parseIp(b);
  if (!x || !y || x.v !== y.v) return false;
  const shift = x.v === 4 ? 8n : 80n;
  return x.n >> shift === y.n >> shift;
}

/**
 * Whether two addresses that differ can still be one route: one block, or two
 * exits of the same relay.
 */
export const sameExit = (a: string, b: string): boolean => sameNetwork(a, b) || (isRelayEgress(a) && isRelayEgress(b));
