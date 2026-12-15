// GET /llms.txt: a plain summary for language-model agents (https://llmstxt.org).
import type { APIEvent } from "filesystem-routing/api";
import { en } from "../lib/i18n/en";
import { SITE_NAME, siteOrigin } from "../lib/site";

export function GET(_event: APIEvent) {
  const o = siteOrigin();
  const body = `# ${SITE_NAME}

> ${en.seo.description}

## Endpoints

- [Plain-text IP](${o}/ip): the caller's IP address, one line. \`curl ${o}/ip\`
- [Connection JSON](${o}/api/ip): IP, family, location, ASN and organisation, Cloudflare edge, TLS.
- [WHOIS / RDAP](${o}/api/whois?q=1.1.1.1): registry record for an IP address, AS number (AS13335) or domain.

## In the browser only

- WebRTC leak test, DNS leak test and browser fingerprint run client-side in the page at ${o}/ and need JavaScript.
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
