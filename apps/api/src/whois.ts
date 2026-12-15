// Whois over RDAP: the registries' JSON successor to port-43 whois. rdap.org
// redirects each query to the registry that holds it (ARIN, RIPE, a TLD
// operator…), so one URL scheme covers addresses, AS numbers and domains.

import { parseLookupTarget, type LookupTarget, type WhoisResult, type WhoisRow } from "@clairvoyance/core";
import { cached, fetchWithTimeout, json, problem } from "./http.ts";

const BOOTSTRAP = "https://rdap.org";
const ONE_DAY = 86_400;

type RdapEvent = { eventAction?: string; eventDate?: string };
type RdapEntity = {
  roles?: string[];
  handle?: string;
  vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
  entities?: RdapEntity[];
};
type RdapObject = {
  objectClassName?: string;
  handle?: string;
  name?: string;
  ldhName?: string;
  unicodeName?: string;
  startAddress?: string;
  endAddress?: string;
  startAutnum?: number;
  endAutnum?: number;
  ipVersion?: string;
  type?: string;
  country?: string;
  status?: string[];
  port43?: string;
  cidr0_cidrs?: Array<{ v4prefix?: string; v6prefix?: string; length?: number }>;
  nameservers?: Array<{ ldhName?: string }>;
  secureDNS?: { delegationSigned?: boolean };
  events?: RdapEvent[];
  entities?: RdapEntity[];
};

function pathFor(t: LookupTarget): string {
  if (t.kind === "ip") return `/ip/${t.value}`;
  if (t.kind === "asn") return `/autnum/${t.value}`;
  return `/domain/${t.value}`;
}

/** A vCard property's text value, e.g. "fn" or "email". */
function vcard(entity: RdapEntity, prop: string): string | null {
  const v = entity.vcardArray?.[1]?.find((p) => p[0] === prop)?.[3];
  if (typeof v === "string") return v.trim() || null;
  if (Array.isArray(v)) return v.filter((x) => typeof x === "string" && x).join(", ") || null;
  return null;
}

/** Every entity with the role, nested ones included (abuse contacts usually sit under the registrant). */
function withRole(entities: RdapEntity[] | undefined, role: string): RdapEntity[] {
  const out: RdapEntity[] = [];
  const walk = (list?: RdapEntity[]) => {
    for (const e of list ?? []) {
      if (e.roles?.includes(role)) out.push(e);
      walk(e.entities);
    }
  };
  walk(entities);
  return out;
}

const eventDate = (o: RdapObject, action: string) =>
  o.events?.find((e) => e.eventAction === action)?.eventDate?.slice(0, 10) ?? null;

export function summarize(t: LookupTarget, o: RdapObject, source: string): WhoisResult {
  const rows: WhoisRow[] = [];
  const add = (label: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== "") rows.push({ label, value: String(value) });
  };
  const org = (role: string) => {
    const e = withRole(o.entities, role)[0];
    return e ? (vcard(e, "fn") ?? e.handle ?? null) : null;
  };

  let title: string;
  if (t.kind === "ip") {
    title = o.name ?? o.handle ?? t.value;
    add("handle", o.handle);
    add("range", o.startAddress && o.endAddress ? `${o.startAddress} – ${o.endAddress}` : null);
    add(
      "cidr",
      o.cidr0_cidrs?.map((c) => `${c.v4prefix ?? c.v6prefix}/${c.length}`).join(", "),
    );
    add("type", o.type);
    add("country", o.country);
    add("registrant", org("registrant"));
  } else if (t.kind === "asn") {
    title = `AS${t.value} ${o.name ?? ""}`.trim();
    add("handle", o.handle);
    add("name", o.name);
    add("country", o.country);
    add("registrant", org("registrant"));
  } else {
    title = o.unicodeName ?? o.ldhName ?? t.value;
    add("registrar", org("registrar"));
    add("status", o.status?.join(", "));
    add("nameservers", o.nameservers?.map((n) => n.ldhName?.toLowerCase()).filter(Boolean).join(", "));
    add("dnssec", o.secureDNS ? (o.secureDNS.delegationSigned ? "signed" : "unsigned") : null);
    add("expires", eventDate(o, "expiration"));
  }
  add("registered", eventDate(o, "registration"));
  add("updated", eventDate(o, "last changed"));
  const abuse = withRole(o.entities, "abuse")[0];
  add("abuse", abuse ? vcard(abuse, "email") : null);
  add("port43", o.port43);

  return { query: String(t.value), kind: t.kind, source, title, rows };
}

export async function handleWhois(request: Request, env: Env, ctx: ExecutionContext) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const target = parseLookupTarget(q);
  if (!target) return problem(400, "Invalid query", "Give an IP address, an AS number (AS13335) or a domain name.");

  return cached(ctx, `whois/${target.kind}/${target.value}`, ONE_DAY, async () => {
    let res: Response;
    try {
      res = await fetchWithTimeout(BOOTSTRAP + pathFor(target), {
        headers: { accept: "application/rdap+json, application/json", "user-agent": env.UPSTREAM_UA },
        redirect: "follow",
      });
    } catch (err) {
      return problem(504, "RDAP upstream timed out", err instanceof Error ? err.message : undefined);
    }
    if (res.status === 404) return problem(404, "Not found", `No registry holds ${target.value}.`);
    if (!res.ok) return problem(502, "RDAP upstream error", `HTTP ${res.status}`);
    const body = (await res.json()) as RdapObject;
    return json(summarize(target, body, new URL(res.url).origin));
  });
}
