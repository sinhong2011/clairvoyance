// Server-only: calls the API Worker over the service binding. Import it
// dynamically behind `import.meta.env.SSR`, so the client build drops it.
import { getRequestEvent } from "@solidjs/web";

export async function callApi(path: string, init?: RequestInit): Promise<Response> {
  // Per call: `ashlar build` loads route modules in Node, where the
  // `cloudflare:` scheme does not exist.
  const { env } = await import("cloudflare:workers");
  // A service binding ignores the host, but in dev the API runs behind Vite,
  // which refuses hosts it does not know. The page's own origin passes both.
  const url = getRequestEvent()?.request.url;
  const origin = url ? new URL(url).origin : "http://localhost";
  return env.API.fetch(new Request(origin + path, init));
}
