import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { classifyFetchError } from "../src/check.ts";
import { randomId, reportInputError } from "../src/report.ts";

const call = (path: string, init: RequestInit = {}) =>
  exports.default.fetch(new Request(`https://api.test${path}`, { ...init, headers: { "cf-connecting-ip": "203.0.113.7", ...init.headers } }));

const validReport = {
  days: 1,
  connection: {
    ip: "203.0.113.7",
    family: 4,
    location: { country: "TW" },
    network: { asn: 3462 },
    edge: { colo: "TPE" },
  },
  probes: { ipv4: { status: "ok", ip: "203.0.113.7", loc: "TW", colo: "TPE", ms: 12 }, ipv6: { status: "fail", error: "unreachable" } },
  browser: { timezone: "Asia/Taipei", languages: ["zh-TW"], platform: "macOS" },
  findings: [{ tone: "ok", text: "dual-stack" }],
};

describe("reports", () => {
  it("creates, reads and deletes with the token", async () => {
    const created = await call("/api/report", { method: "POST", body: JSON.stringify(validReport), headers: { "content-type": "application/json" } });
    expect(created.status).toBe(201);
    const { id, deleteToken, expiresAt } = (await created.json()) as { id: string; deleteToken: string; expiresAt: string };
    expect(id).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(23 * 3600_000);

    const read = await call(`/api/report/${id}`);
    expect(read.status).toBe(200);
    const report = (await read.json()) as Record<string, unknown>;
    expect(report.id).toBe(id);
    expect(report).not.toHaveProperty("deleteTokenSha256");

    expect((await call(`/api/report/${id}`, { method: "DELETE", headers: { authorization: "Bearer wrong" } })).status).toBe(403);
    expect((await call(`/api/report/${id}`, { method: "DELETE" })).status).toBe(401);
    expect((await call(`/api/report/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${deleteToken}` } })).status).toBe(204);
    expect((await call(`/api/report/${id}`)).status).toBe(404);
  });

  it("refuses malformed and oversized bodies", async () => {
    expect((await call("/api/report", { method: "POST", body: "nope" })).status).toBe(400);
    expect((await call("/api/report", { method: "POST", body: JSON.stringify({ ...validReport, days: 365 }) })).status).toBe(400);
    expect((await call("/api/report", { method: "POST", body: "x".repeat(40_000) })).status).toBe(413);
    expect((await call("/api/report/not-an-id")).status).toBe(404);
  });

  it("validates the report shape", () => {
    expect(reportInputError(validReport)).toBeNull();
    expect(reportInputError({ ...validReport, connection: null })).toMatch(/connection/);
    expect(reportInputError({ ...validReport, findings: [{ tone: 1 }] })).toMatch(/findings/);
  });

  it("makes ids from the full alphabet", () => {
    const ids = new Set(Array.from({ length: 200 }, () => randomId(12)));
    expect(ids.size).toBe(200);
    expect([...ids].join("")).toMatch(/^[0-9A-Za-z]+$/);
  });
});

describe("check", () => {
  it("refuses private and non-web targets before fetching", async () => {
    for (const url of ["http://127.0.0.1", "localhost", "ftp://example.com", ""]) {
      expect((await call(`/api/check?url=${encodeURIComponent(url)}`)).status, url).toBe(400);
    }
  });

  it("names common failures", () => {
    expect(classifyFetchError(new DOMException("t", "TimeoutError"))).toMatch(/timed out/);
    expect(classifyFetchError(new Error("DNS lookup failed"))).toBe("DNS lookup failed");
    expect(classifyFetchError(new Error("Connection refused"))).toBe("connection refused");
    expect(classifyFetchError(new Error("Network connection failed: failed to lookup address information: nodename nor servname provided"))).toBe("DNS lookup failed");
  });
});

describe("ping", () => {
  it("asks for a WebSocket upgrade", async () => {
    expect((await call("/api/ws/ping")).status).toBe(426);
  });

  it("echoes over a WebSocket", async () => {
    const res = await call("/api/ws/ping", { headers: { upgrade: "websocket" } });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    const messages: string[] = [];
    const done = new Promise<void>((resolve) => {
      ws.addEventListener("message", (e) => {
        messages.push(String(e.data));
        if (messages.length === 2) resolve();
      });
    });
    ws.send("ping:1");
    await done;
    expect(JSON.parse(messages[0]!)).toMatchObject({ type: "hello" });
    expect(messages[1]).toBe("ping:1");
    ws.close();
  });
});
