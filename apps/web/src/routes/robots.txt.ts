// GET /robots.txt: index the page, not the JSON and plain-text endpoints.
import type { APIEvent } from "filesystem-routing/api";
import { siteOrigin } from "../lib/site";

export function GET(_event: APIEvent) {
  const origin = siteOrigin();
  const body = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /ip", "", `Sitemap: ${origin}/sitemap.xml`, ""].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
