// GET /sitemap.xml: one page today; the share reports under /r/ are personal and stay out.
import type { APIEvent } from "filesystem-routing/api";
import { siteOrigin } from "../lib/site";

const PAGES = [{ path: "/", changefreq: "weekly", priority: "1.0" }];

export function GET(_event: APIEvent) {
  const origin = siteOrigin();
  const urls = PAGES.map(
    (p) => `  <url>\n    <loc>${origin}${p.path}</loc>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`,
  ).join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
