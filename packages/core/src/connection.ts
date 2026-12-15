// What the edge knows about the visitor's connection. Cloudflare attaches these
// fields to every request as `request.cf`, so the Worker answers "who am I"
// without a geolocation database or a third-party API.

/** The subset of Cloudflare's `IncomingRequestCfProperties` this app reads. */
export type EdgeProperties = {
  asn?: number;
  asOrganization?: string;
  colo?: string;
  country?: string;
  isEUCountry?: string;
  city?: string;
  continent?: string;
  latitude?: string;
  longitude?: string;
  postalCode?: string;
  region?: string;
  regionCode?: string;
  timezone?: string;
  httpProtocol?: string;
  tlsVersion?: string;
  tlsCipher?: string;
  clientTcpRtt?: number;
};

export type Connection = {
  ip: string;
  family: 4 | 6 | null;
  location: {
    country: string | null;
    region: string | null;
    city: string | null;
    postalCode: string | null;
    continent: string | null;
    latitude: number | null;
    longitude: number | null;
    timezone: string | null;
    eu: boolean;
  };
  network: {
    asn: number | null;
    organization: string | null;
  };
  edge: {
    /** IATA code of the Cloudflare data centre that answered. */
    colo: string | null;
    httpProtocol: string | null;
    tlsVersion: string | null;
    tlsCipher: string | null;
    /** Round trip between the visitor and the edge, in ms, from the TCP handshake. Absent on QUIC. */
    tcpRtt: number | null;
  };
  client: {
    userAgent: string | null;
    acceptLanguage: string | null;
  };
  observedAt: string;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** 4 or 6 for a literal address, null for anything else. */
export function ipFamily(ip: string): 4 | 6 | null {
  if (isIPv4(ip)) return 4;
  if (isIPv6(ip)) return 6;
  return null;
}

/**
 * Reads the visitor's connection from a Worker request. `cf` is passed in
 * rather than read off the request so tests and non-Workers runtimes can
 * supply their own.
 */
export function describeConnection(request: Request, cf: EdgeProperties | undefined = (request as Request & { cf?: EdgeProperties }).cf): Connection {
  const h = request.headers;
  const ip = h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? "";
  return {
    ip,
    family: ipFamily(ip),
    location: {
      country: str(cf?.country),
      region: str(cf?.region),
      city: str(cf?.city),
      postalCode: str(cf?.postalCode),
      continent: str(cf?.continent),
      latitude: num(cf?.latitude),
      longitude: num(cf?.longitude),
      timezone: str(cf?.timezone),
      eu: cf?.isEUCountry === "1",
    },
    network: {
      asn: num(cf?.asn),
      organization: str(cf?.asOrganization),
    },
    edge: {
      colo: str(cf?.colo),
      httpProtocol: str(cf?.httpProtocol),
      tlsVersion: str(cf?.tlsVersion),
      tlsCipher: str(cf?.tlsCipher),
      tcpRtt: num(cf?.clientTcpRtt) || null,
    },
    client: {
      userAgent: h.get("user-agent"),
      acceptLanguage: h.get("accept-language"),
    },
    observedAt: new Date().toISOString(),
  };
}

// ---------- address syntax ----------

const V4_OCTET = "(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const V4 = new RegExp(`^${V4_OCTET}(\\.${V4_OCTET}){3}$`);

export function isIPv4(s: string): boolean {
  return V4.test(s);
}

export function isIPv6(s: string): boolean {
  if (!s.includes(":") || s.length > 45) return false;
  let body = s;
  // An embedded IPv4 tail (::ffff:1.2.3.4) counts as two groups.
  const lastColon = body.lastIndexOf(":");
  const tail = body.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (!isIPv4(tail)) return false;
    body = body.slice(0, lastColon + 1) + "0:0";
  }
  const halves = body.split("::");
  if (halves.length > 2) return false;
  const groups = (part: string) => (part === "" ? [] : part.split(":"));
  const head = groups(halves[0]!);
  const rest = halves.length === 2 ? groups(halves[1]!) : [];
  const all = [...head, ...rest];
  if (!all.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false;
  const count = all.length;
  return halves.length === 2 ? count < 8 : count === 8;
}
