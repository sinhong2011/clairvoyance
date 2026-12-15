import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { summarize } from "../src/whois.ts";

const get = (path: string, headers: Record<string, string> = {}) =>
  exports.default.fetch(new Request(`https://api.test${path}`, { headers }));

describe("api worker", () => {
  it("answers curl with the bare IP", async () => {
    const res = await get("/", { "cf-connecting-ip": "203.0.113.7", "user-agent": "curl/8.7.1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("203.0.113.7\n");
  });

  it("describes the connection as JSON", async () => {
    const res = await get("/api/ip", { "cf-connecting-ip": "2001:db8::5" });
    const body = (await res.json()) as { ip: string; family: number };
    expect(body.ip).toBe("2001:db8::5");
    expect(body.family).toBe(6);
  });

  it("validates whois queries before any upstream call", async () => {
    const res = await get("/api/whois?q=not%20a%20host");
    expect(res.status).toBe(400);
  });

  it("404s unknown paths and refuses POST", async () => {
    expect((await get("/nope")).status).toBe(404);
    const post = await exports.default.fetch(new Request("https://api.test/api/ip", { method: "POST" }));
    expect(post.status).toBe(405);
  });
});

describe("RDAP summary", () => {
  it("pulls the useful fields out of an IP network object", () => {
    const r = summarize(
      { kind: "ip", value: "1.1.1.1", family: 4 },
      {
        handle: "1.1.1.0 - 1.1.1.255",
        name: "APNIC-LABS",
        startAddress: "1.1.1.0",
        endAddress: "1.1.1.255",
        country: "AU",
        cidr0_cidrs: [{ v4prefix: "1.1.1.0", length: 24 }],
        events: [{ eventAction: "registration", eventDate: "2011-08-10T23:12:35Z" }],
        entities: [
          {
            roles: ["registrant"],
            vcardArray: ["vcard", [["fn", {}, "text", "APNIC Research and Development"]]],
            entities: [{ roles: ["abuse"], vcardArray: ["vcard", [["email", {}, "text", "helpdesk@apnic.net"]]] }],
          },
        ],
      },
      "https://rdap.apnic.net",
    );
    expect(r.title).toBe("APNIC-LABS");
    const get = (k: string) => r.rows.find((x) => x.label === k)?.value;
    expect(get("cidr")).toBe("1.1.1.0/24");
    expect(get("registrant")).toBe("APNIC Research and Development");
    expect(get("abuse")).toBe("helpdesk@apnic.net");
    expect(get("registered")).toBe("2011-08-10");
  });
});
