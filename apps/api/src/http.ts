// Small response helpers shared by the routes.

export const json = (data: unknown, init: ResponseInit = {}) =>
  Response.json(data, {
    ...init,
    headers: { "access-control-allow-origin": "*", ...init.headers },
  });

export const text = (body: string, init: ResponseInit = {}) =>
  new Response(body, {
    ...init,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "access-control-allow-origin": "*",
      ...init.headers,
    },
  });

export const problem = (status: number, error: string, detail?: string) =>
  json({ error, ...(detail ? { detail } : {}) }, { status, headers: { "cache-control": "no-store" } });

/** fetch with a deadline; aborts the upstream request when it passes. */
export async function fetchWithTimeout(input: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const { timeoutMs = 8000, ...rest } = init;
  return fetch(input, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
}

/**
 * Serves from the edge cache when it can, otherwise runs `produce` and stores
 * a successful answer for `ttl` seconds.
 */
export async function cached(
  ctx: ExecutionContext,
  key: string,
  ttl: number,
  produce: () => Promise<Response>,
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(`https://cache.clairvoyance.internal/${key}`);
  const hit = await cache.match(cacheKey);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set("x-cache", "HIT");
    return res;
  }
  const res = await produce();
  if (res.ok) {
    const stored = new Response(res.clone().body, res);
    stored.headers.set("cache-control", `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(cacheKey, stored));
  }
  res.headers.set("x-cache", "MISS");
  return res;
}
