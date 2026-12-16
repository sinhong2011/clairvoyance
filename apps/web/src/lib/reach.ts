// Can this browser reach the sites people care about? Each probe is a no-cors
// request for something tiny: any HTTP answer, even a 404, means the network
// let it through; only a network-level failure (DNS block, reset, firewall,
// timeout, a blocking extension) rejects. Mainland Chinese sites are there as
// a reference: they answer where the rest of the list is blocked.

import type { Finding } from "./findings";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["reach"]["verdicts"];

export type ReachGroup = "web" | "ai" | "social" | "cn";

export type ReachSite = { name: string; group: ReachGroup; url: string };

export const SITES: ReachSite[] = [
  { name: "Google", group: "web", url: "https://www.google.com/generate_204" },
  { name: "YouTube", group: "web", url: "https://www.youtube.com/generate_204" },
  { name: "Wikipedia", group: "web", url: "https://www.wikipedia.org/static/favicon/wikipedia.ico" },
  { name: "Netflix", group: "web", url: "https://www.netflix.com/favicon.ico" },
  { name: "ChatGPT", group: "ai", url: "https://chatgpt.com/favicon.ico" },
  { name: "Claude", group: "ai", url: "https://claude.ai/favicon.ico" },
  { name: "Gemini", group: "ai", url: "https://gemini.google.com/favicon.ico" },
  { name: "GitHub", group: "ai", url: "https://github.com/favicon.ico" },
  { name: "X", group: "social", url: "https://x.com/favicon.ico" },
  { name: "Instagram", group: "social", url: "https://www.instagram.com/favicon.ico" },
  { name: "Facebook", group: "social", url: "https://www.facebook.com/favicon.ico" },
  { name: "TikTok", group: "social", url: "https://www.tiktok.com/favicon.ico" },
  { name: "Reddit", group: "social", url: "https://www.reddit.com/favicon.ico" },
  { name: "Telegram", group: "social", url: "https://telegram.org/favicon.ico" },
  { name: "WhatsApp", group: "social", url: "https://web.whatsapp.com/favicon.ico" },
  { name: "Baidu", group: "cn", url: "https://www.baidu.com/favicon.ico" },
  { name: "Bilibili", group: "cn", url: "https://www.bilibili.com/favicon.ico" },
];

export const GROUPS: ReachGroup[] = ["web", "ai", "social", "cn"];

export const hostOf = (site: ReachSite) => new URL(site.url).hostname.replace(/^www\./, "");

/** Slower than this to connect is worth a mark. */
export const SLOW_MS = 1500;
export const TIMEOUT_MS = 6000;

export type ReachOutcome = { ok: true; ms: number } | { ok: false; error: string };

/** One site: a fresh connection, so the time includes DNS, TCP and TLS. */
export async function reachOnce(site: ReachSite, signal: AbortSignal): Promise<ReachOutcome> {
  const started = performance.now();
  try {
    await fetch(site.url, {
      mode: "no-cors",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    return { ok: true, ms: Math.round(performance.now() - started) };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : "";
    return { ok: false, error: name === "TimeoutError" ? "timed out" : name === "AbortError" ? "cancelled" : "unreachable" };
  }
}

/** What the results add up to, in the language of `v`. */
export function assessReach(results: ReadonlyArray<{ site: ReachSite; outcome: ReachOutcome }>, v: Verdicts = en.reach.verdicts): Finding[] {
  const failed = results.filter((r) => !r.outcome.ok);
  const names = (rs: typeof results) => rs.map((r) => r.site.name).join(", ");
  if (!results.length) return [];
  if (failed.length === results.length) return [{ tone: "warn", text: v.none }];

  const out: Finding[] = [];
  const outside = results.filter((r) => r.site.group !== "cn");
  const cn = results.filter((r) => r.site.group === "cn");
  const outsideFailed = outside.filter((r) => !r.outcome.ok);
  const cnUp = cn.length > 0 && cn.every((r) => r.outcome.ok);
  // Most of the world blocked while Chinese sites answer: the Great Firewall's signature.
  if (cnUp && outside.length && outsideFailed.length / outside.length >= 0.6) {
    out.push({ tone: "warn", text: v.firewall(names(outsideFailed)) });
  } else if (!failed.length) {
    out.push({ tone: "ok", text: v.all(results.length) });
  } else {
    out.push({ tone: "warn", text: v.some(names(failed)) });
  }
  const slow = results.filter((r) => r.outcome.ok && r.outcome.ms >= SLOW_MS);
  if (slow.length) out.push({ tone: "info", text: v.slow(names(slow)) });
  return out;
}
