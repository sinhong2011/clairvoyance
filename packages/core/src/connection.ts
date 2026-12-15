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
  clientQuicRtt?: number;
  /** The key exchange the TLS handshake settled on, e.g. "X25519MLKEM768". */
  tlsClientKeyExchangeGroup?: string;
  tlsClientCiphersSha1?: string;
  tlsClientExtensionsSha1?: string;
  tlsClientHelloLength?: string | number;
  /** Transport telemetry: the edge's latest estimate of the delivery rate to the client, in bytes/s. */
  edgeL4?: { deliveryRate?: number };
  /** Request header names in the order the client sent them. */
  requestHeaderNames?: string[];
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
    /** The same over QUIC (HTTP/3). */
    quicRtt: number | null;
    /** The edge's estimate of how fast it can deliver to the visitor, in bits per second. */
    deliveryRateBps: number | null;
  };
  tls: {
    keyExchange: string | null;
    /** Whether the key exchange is post-quantum (ML-KEM hybrid). Null when the edge did not say. */
    postQuantum: boolean | null;
    /** Fingerprints of the ClientHello: which ciphers and extensions, in order. Same client build → same values. */
    ciphersSha1: string | null;
    extensionsSha1: string | null;
    helloLength: number | null;
  };
  proxy: ProxyEvidence;
  client: {
    userAgent: string | null;
    acceptLanguage: string | null;
    /** Header names in the order the client sent them, when the edge reports it. */
    headerOrder: string[] | null;
  };
  observedAt: string;
};

/**
 * Headers a proxy between the visitor and the edge leaves behind. Cloudflare
 * appends the connecting address to X-Forwarded-For, so any other address in
 * it was put there before the request reached the edge.
 */
export type ProxyEvidence = {
  /** Addresses in X-Forwarded-For other than the one that connected. */
  forwardedFor: string[];
  via: string | null;
  forwarded: string | null;
  /** Other proxy-identifying headers, as [name, value]. */
  other: Array<[string, string]>;
};

// Not X-Forwarded-Host: dev servers and the app's own reverse proxies add it.
const PROXY_HEADERS = ["x-proxy-id", "proxy-connection", "x-bluecoat-via", "client-ip", "x-client-ip", "x-originating-ip"];

export function proxyEvidence(headers: Headers, connectingIp: string): ProxyEvidence {
  const forwardedFor = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== connectingIp);
  return {
    forwardedFor: [...new Set(forwardedFor)],
    via: headers.get("via"),
    forwarded: headers.get("forwarded"),
    other: PROXY_HEADERS.flatMap((name) => {
      const v = headers.get(name);
      return v ? [[name, v] as [string, string]] : [];
    }),
  };
}

export const hasProxyEvidence = (p: ProxyEvidence) => p.forwardedFor.length > 0 || !!p.via || !!p.forwarded || p.other.length > 0;

/** ML-KEM (and the earlier Kyber drafts) mark a post-quantum hybrid key exchange. */
export const isPostQuantumGroup = (group: string) => /mlkem|kyber/i.test(group);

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
      quicRtt: num(cf?.clientQuicRtt) || null,
      deliveryRateBps: num(cf?.edgeL4?.deliveryRate) ? num(cf?.edgeL4?.deliveryRate)! * 8 : null,
    },
    tls: {
      keyExchange: str(cf?.tlsClientKeyExchangeGroup),
      postQuantum: str(cf?.tlsClientKeyExchangeGroup) ? isPostQuantumGroup(cf!.tlsClientKeyExchangeGroup!) : null,
      ciphersSha1: str(cf?.tlsClientCiphersSha1),
      extensionsSha1: str(cf?.tlsClientExtensionsSha1),
      helloLength: num(cf?.tlsClientHelloLength) || null,
    },
    proxy: proxyEvidence(h, ip),
    client: {
      userAgent: h.get("user-agent"),
      acceptLanguage: h.get("accept-language"),
      headerOrder: Array.isArray(cf?.requestHeaderNames) ? cf.requestHeaderNames.filter((n) => typeof n === "string") : null,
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
