// "Is it down for everyone, or just me?": fetch the URL from the edge.
// The browser fetches the same URL itself; comparing the two answers says
// whether the problem is the site or the visitor's own network.

import { parseCheckTarget, type CheckResult } from "@clairvoyance/core";
import { fetchWithTimeout, json, problem } from "./http.ts";

const MAX_REDIRECTS = 5;

/** Turns a runtime fetch error into words a person can act on. */
export function classifyFetchError(err: unknown): string {
  if (err instanceof DOMException && err.name === "TimeoutError") return "timed out after 8s";
  const msg = err instanceof Error ? err.message : String(err);
  if (/dns|resolve|ENOTFOUND|getaddrinfo|lookup address/i.test(msg)) return "DNS lookup failed";
  if (/refused/i.test(msg)) return "connection refused";
  if (/tls|ssl|certificate|handshake/i.test(msg)) return "TLS handshake failed";
  if (/reset/i.test(msg)) return "connection reset";
  return msg.slice(0, 160) || "network error";
}

export async function handleCheck(request: Request, env: Env) {
  const input = new URL(request.url).searchParams.get("url") ?? "";
  const target = parseCheckTarget(input);
  if (!target) return problem(400, "Invalid URL", "Give a public http(s) URL or host name.");

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await env.LIMITS.limit({ key: `check:${ip}` });
  if (!success) return problem(429, "Too many checks", "Try again in a minute.");

  const colo = (request as Request & { cf?: { colo?: string } }).cf?.colo ?? null;
  const started = performance.now();
  let url = target.url;
  let redirects = 0;
  try {
    for (;;) {
      const res = await fetchWithTimeout(url, {
        method: "GET",
        redirect: "manual",
        headers: { "user-agent": `${env.UPSTREAM_UA} (uptime check)`, accept: "text/html,*/*;q=0.8" },
      });
      // Only the status line and headers matter; don't download the body.
      await res.body?.cancel();
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location && redirects < MAX_REDIRECTS) {
        const next = parseCheckTarget(new URL(location, url).toString());
        if (!next) break;
        url = next.url;
        redirects++;
        continue;
      }
      const result: CheckResult = {
        url: target.url,
        colo,
        ok: res.status < 500,
        status: res.status,
        statusText: res.statusText || null,
        finalUrl: url,
        redirects,
        ms: Math.round(performance.now() - started),
        server: res.headers.get("server"),
        error: null,
      };
      return json(result, { headers: { "cache-control": "no-store" } });
    }
  } catch (err) {
    const result: CheckResult = {
      url: target.url,
      colo,
      ok: false,
      status: null,
      statusText: null,
      finalUrl: url,
      redirects,
      ms: Math.round(performance.now() - started),
      server: null,
      error: classifyFetchError(err),
    };
    return json(result, { headers: { "cache-control": "no-store" } });
  }
  return problem(502, "Redirected somewhere that cannot be checked");
}
