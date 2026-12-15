import { isIPv4, isIPv6 } from "./connection.ts";

// Classifies what someone typed into a lookup: an address, an AS number or a
// domain name. Shared by the terminal (to pick a command) and the API (to
// validate before any network hop).

export type LookupTarget =
  | { kind: "ip"; value: string; family: 4 | 6 }
  | { kind: "asn"; value: number }
  | { kind: "domain"; value: string };

const DOMAIN = /^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/i;

export function parseLookupTarget(input: string): LookupTarget | null {
  const raw = input.trim();
  if (!raw) return null;
  if (isIPv4(raw)) return { kind: "ip", value: raw, family: 4 };
  const bare = raw.replace(/^\[|\]$/g, "");
  if (isIPv6(bare)) return { kind: "ip", value: bare.toLowerCase(), family: 6 };
  const asn = /^(?:as)?(\d{1,10})$/i.exec(raw);
  if (asn) {
    const n = Number(asn[1]);
    return n > 0 && n <= 4294967295 ? { kind: "asn", value: n } : null;
  }
  // Accept a pasted URL and keep its host.
  let host = raw.toLowerCase();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "");
  return DOMAIN.test(host) ? { kind: "domain", value: host } : null;
}
