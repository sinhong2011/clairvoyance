// GET /ip → your address as plain text, for `curl https://<host>/ip`.
import { describeConnection } from "@clairvoyance/core";
import type { APIEvent } from "filesystem-routing/api";

export function GET(event: APIEvent) {
  return new Response(`${describeConnection(event.request).ip}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" },
  });
}
