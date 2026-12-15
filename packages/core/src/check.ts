import { isIPv4, isIPv6 } from "./connection.ts";

// "Is it down for everyone, or just me?" The same URL is fetched from the
// edge and from the browser; these are the shared input rules and the shape
// of the edge's answer.

export type CheckTarget = { url: string; host: string };

const PRIVATE_V4 = [/^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^0\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];

/** A public http(s) URL from what someone typed ("example.com", "https://x.dev/path"). */
export function parseCheckTarget(input: string): CheckTarget | null {
  let raw = input.trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (isIPv4(host) && PRIVATE_V4.some((r) => r.test(host))) return null;
  if (isIPv6(host) && (host === "::1" || /^f[cd]/.test(host) || host.startsWith("fe80:"))) return null;
  if (!isIPv4(host) && !isIPv6(host) && !host.includes(".")) return null;
  url.hash = "";
  return { url: url.toString(), host };
}

export type CheckResult = {
  url: string;
  /** The Cloudflare data centre the check ran from. */
  colo: string | null;
  ok: boolean;
  status: number | null;
  statusText: string | null;
  /** Where redirects ended. */
  finalUrl: string | null;
  redirects: number;
  /** Milliseconds until the response headers arrived. */
  ms: number;
  server: string | null;
  error: string | null;
};
