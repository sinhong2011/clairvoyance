// clairvoyance API Worker.
//
//   GET /                 your IP as plain text (for curl)
//   GET /json             your connection as JSON
//   GET /api/ip           your connection as JSON
//   GET /api/whois?q=     RDAP whois for an IP, AS number or domain
//   GET /api/health       liveness
//
// Everything about the visitor comes from `request.cf`: no geolocation
// database, no third-party lookup on the hot path.

import { describeConnection } from "@clairvoyance/core";
import { json, problem, text } from "./http.ts";
import { handleWhois } from "./whois.ts";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, OPTIONS",
          "access-control-max-age": "86400",
        },
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return problem(405, "Method not allowed");

    const noStore = { "cache-control": "no-store" };
    switch (url.pathname) {
      case "/":
      case "/ip":
        return text(`${describeConnection(request).ip}\n`, { headers: noStore });
      case "/json":
      case "/api/ip":
        return json(describeConnection(request), { headers: noStore });
      case "/api/whois":
        return handleWhois(request, env, ctx);
      case "/api/health":
        return json({ ok: true, service: "clairvoyance-api" }, { headers: noStore });
      default:
        return problem(404, "Not found");
    }
  },

  async scheduled(controller) {
    // Phase 2 fills this in: download the offline datasets and publish them to D1/R2.
    console.log(`dataset refresh tick (${controller.cron}): no datasets configured yet`);
  },
} satisfies ExportedHandler<Env>;
