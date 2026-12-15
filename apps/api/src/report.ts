// Shared reports in Workers KV. Each one expires on its own (expirationTtl),
// so there is nothing to clean up. The creator gets a delete token; KV keeps
// only its SHA-256.

import { REPORT_DAYS, REPORT_ID, REPORT_MAX_BYTES, type Report, type ReportInput } from "@clairvoyance/core";
import { json, problem } from "./http.ts";

type Stored = Report & { deleteTokenSha256: string };

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function randomId(length: number): string {
  // Rejection sampling keeps every character equally likely.
  const out: string[] = [];
  const buf = new Uint8Array(length * 2);
  while (out.length < length) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < 248 && out.length < length) out.push(ALPHABET[b % 62]!);
    }
  }
  return out.join("");
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks the shape the web app sends; returns why it is not a report, or null. */
export function reportInputError(body: unknown): string | null {
  if (!isObj(body)) return "body must be an object";
  if (!REPORT_DAYS.includes(body.days as (typeof REPORT_DAYS)[number])) return `days must be one of ${REPORT_DAYS.join(", ")}`;
  const c = body.connection;
  if (!isObj(c) || typeof c.ip !== "string" || !isObj(c.location) || !isObj(c.network) || !isObj(c.edge)) return "connection is missing";
  if (!isObj(body.probes) || !isObj(body.probes.ipv4) || !isObj(body.probes.ipv6)) return "probes are missing";
  if (!Array.isArray(body.findings) || body.findings.length > 40) return "findings must be a list";
  if (!body.findings.every((f) => isObj(f) && typeof f.text === "string" && typeof f.tone === "string")) return "findings are malformed";
  if (body.browser !== null && !isObj(body.browser)) return "browser is malformed";
  return null;
}

export async function createReport(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await env.LIMITS.limit({ key: `report:${ip}` });
  if (!success) return problem(429, "Too many reports", "Try again in a minute.");

  const text = await request.text();
  if (text.length > REPORT_MAX_BYTES) return problem(413, "Report too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return problem(400, "Body is not JSON");
  }
  const invalid = reportInputError(body);
  if (invalid) return problem(400, "Invalid report", invalid);
  const input = body as ReportInput;

  const id = randomId(12);
  const deleteToken = randomId(32);
  const now = new Date();
  const expires = new Date(now.getTime() + input.days * 86_400_000);
  const stored: Stored = {
    id,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    connection: input.connection,
    probes: input.probes,
    browser: input.browser,
    findings: input.findings,
    deleteTokenSha256: await sha256(deleteToken),
  };
  await env.REPORTS.put(`report:${id}`, JSON.stringify(stored), { expirationTtl: input.days * 86_400 });
  return json({ id, expiresAt: stored.expiresAt, deleteToken }, { status: 201, headers: { "cache-control": "no-store" } });
}

export async function readReport(id: string, env: Env) {
  if (!REPORT_ID.test(id)) return problem(404, "Not found");
  const stored = await env.REPORTS.get<Stored>(`report:${id}`, "json");
  if (!stored) return problem(404, "Not found", "This report has expired or was deleted.");
  const { deleteTokenSha256: _, ...report } = stored;
  return json(report satisfies Report, { headers: { "cache-control": "private, max-age=60", "x-robots-tag": "noindex" } });
}

export async function deleteReport(request: Request, id: string, env: Env) {
  if (!REPORT_ID.test(id)) return problem(404, "Not found");
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return problem(401, "Delete token required");
  const stored = await env.REPORTS.get<Stored>(`report:${id}`, "json");
  if (!stored) return problem(404, "Not found");
  if ((await sha256(token)) !== stored.deleteTokenSha256) return problem(403, "Wrong delete token");
  await env.REPORTS.delete(`report:${id}`);
  return new Response(null, { status: 204 });
}
