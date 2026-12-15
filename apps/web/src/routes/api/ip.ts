// GET /api/ip → your connection as JSON. Answered here rather than proxied, so
// the request's own `cf` object is the one described.
import { describeConnection } from "@clairvoyance/core";
import type { APIEvent } from "filesystem-routing/api";

export function GET(event: APIEvent) {
  return Response.json(describeConnection(event.request), { headers: { "cache-control": "no-store" } });
}
