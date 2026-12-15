// Every other /api/* request goes to the API Worker over the service binding:
// same origin for the browser, no public hop between the two Workers.
import type { APIEvent } from "filesystem-routing/api";

async function forward(event: APIEvent) {
  try {
    // Imported per request: `ashlar build` loads endpoint modules in Node to
    // read their exports, where the `cloudflare:` scheme does not exist.
    const { env } = await import("cloudflare:workers");
    return await env.API.fetch(event.request);
  } catch (err) {
    return Response.json(
      {
        error: "API Worker unavailable",
        detail: import.meta.env.DEV ? "Start it with `pnpm dev:api` (or `pnpm dev` at the repo root)." : String(err),
      },
      { status: 503 },
    );
  }
}

export const GET = forward;
export const HEAD = forward;
export const POST = forward;
export const DELETE = forward;
