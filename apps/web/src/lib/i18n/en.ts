// The English messages, and the shape every other language must match.
// `{word}` in a string marks a highlighted word (see rich()); keep the braces
// around the same word in a translation.

/** `help <command>`: what it does, examples (what to type, what it shows), and notes. */
export type Detail = {
  about: string;
  examples: ReadonlyArray<readonly [string, string]>;
  notes?: readonly string[];
};

/** Fixes the keys of the command details while each one keeps the Detail shape. */
const details = <K extends string>(d: Record<K, Detail>): Record<K, Detail> => d;

export const en = {
  meta: {
    description: "See your connection the way the network does: IP, network, edge and leaks, in a terminal.",
    notFound: "Not found",
    reportNotFound: "Report not found",
    report: (id: string) => `Report ${id}`,
  },
  chrome: {
    runCommand: "Run a command…",
    language: (name: string) => `Language: ${name}`,
    footer: "Your details come from the Cloudflare edge that answered this request. Nothing is stored.",
    tagline: "see your connection the way the network does",
    bootHint: "type {help}, or press {⌘K} for the palette · new here? type {tour}",
  },
  palette: {
    title: "Commands",
    placeholder: "Type a command…",
    empty: "No command matches.",
    appearance: "Appearance",
    commands: "Commands",
    colorTheme: "Color theme…",
    language: "Language…",
  },
  themes: {
    title: "Color theme",
    placeholder: "Select color theme (↑↓ to preview)",
    empty: "No theme matches.",
    heading: "Editor & IDE themes",
    light: "light",
    dark: "dark",
  },
  languages: {
    title: "Language",
    placeholder: "Select a language",
    empty: "No language matches.",
  },
  term: {
    notFound: (name: string) => `command not found: ${name}`,
    tryHelp: "type {help} to see what is here",
    running: "running… press Ctrl+C to cancel",
    output: "Terminal output",
    input: "Command",
    spinRunning: "running",
    spinDone: "done",
    spinFailed: "failed",
    waitHint: "Enter for the next step · Esc to stop",
    next: "next ↵",
    stop: "stop",
  },
  status: {
    up: "up",
    down: "down",
    probing: "probing",
    unknown: "unknown",
    themeButton: (name: string) => `Color theme: ${name}. Change`,
  },
  /** Error codes from the browser checks and the API, in words. */
  errors: {
    unreachable: "unreachable",
    timedOut: "timed out",
    cancelled: "cancelled",
    noRoute: "no route",
    noIpv6Route: "no IPv6 route",
    emptyTrace: "no address in the answer",
    dns: "DNS lookup failed",
    refused: "connection refused",
    tls: "TLS handshake failed",
    reset: "connection reset",
    timedOut8s: "timed out after 8s",
    rateLimited: "too many requests, try again in a minute",
  },
  inspector: {
    title: "Inspector",
    view: "Inspector view",
    fields: "Fields",
    identity: "Identity",
    location: "Location",
    network: "Network",
    edge: "Edge",
    security: "Security",
    browser: "Browser",
    address: "Address",
    country: "Country",
    region: "Region",
    city: "City",
    coords: "Coords",
    timezone: "Time zone",
    asn: "ASN",
    operator: "Operator",
    dataCentre: "Data centre",
    protocol: "Protocol",
    rtt: "RTT",
    link: "Link",
    keyExchange: "Key exchange",
    fingerprint: "Fingerprint",
    proxy: "Proxy",
    languages: "Languages",
    platform: "Platform",
    screen: "Screen",
    notMeasured: "not measured",
    notReported: "not reported",
    edgeEstimate: "edge estimate",
    postQuantum: "post-quantum ✓",
    classical: "classical",
    headersFound: "headers found",
    noneSeen: "none seen",
    probing: "probing…",
    notProbed: "not probed",
    on: "on",
    off: "off",
    copy: (label: string, value: string) => `Copy ${label}: ${value}`,
  },
  cmd: {
    help: "list commands, or explain one: help check",
    tour: "a guided walkthrough of what this shows, step by step",
    whoami: "your IP, location, network and edge, as Cloudflare sees them",
    probe: "test IPv4 and IPv6 separately, compare with what the browser says",
    whois: "registry record over RDAP",
    check: "down for everyone, or just you? fetch it from the edge and from here",
    ping: "WebSocket round trips to the nearest edge: latency, jitter, loss",
    tls: "the TLS handshake: post-quantum key exchange, cipher, fingerprint",
    headers: "header order and anything a proxy added on the way",
    share: "a read-only link to these results that expires on its own",
    unshare: "delete a report you shared from this browser",
    country: "the country your IP is placed in, by name",
    curl: "get your IP from a shell",
    copy: "copy your IP to the clipboard",
    theme: "editor colour themes: list, pick one, or set light/dark",
    lang: "interface language: list or switch",
    history: "commands run in this session",
    clear: "clear the screen",
    about: "what this is and where the data comes from",
  },
  help: {
    keys: "⌘K / Ctrl+K palette · ↑↓ history · Tab complete · Ctrl+C cancel · Ctrl+L clear",
    more: "{help <command>} explains a command with examples · {tour} walks you through the main ones",
    aliases: "also",
    examples: "examples",
    unknown: (name: string) => `help: no command called "${name}". Type help to list them.`,
  },
  detail: details({
    help: {
      about: "Lists every command. Give it a command name to see what that command does, how to read its output, and examples.",
      examples: [
        ["help", "all commands"],
        ["help check", "everything about check"],
      ],
    },
    tour: {
      about: "Runs the main commands one at a time and explains, in plain words, what each result means. Enter moves to the next step, Esc stops.",
      examples: [["tour", "start the walkthrough"]],
    },
    whoami: {
      about:
        "What the Cloudflare edge that answered this page saw: your public IP, where it places it, the network (AS) it belongs to, and the connection itself. It comes from the request, not a geolocation database, so with a VPN you see the VPN's exit.",
      examples: [
        ["whoami", "print it again"],
        ["ip", "the same, shorter"],
      ],
    },
    probe: {
      about:
        "Reaches Cloudflare from your browser over IPv4 and over IPv6 separately, and reads the browser's own time zone and languages, then compares them. One IP family leaving from another country, or a clock that disagrees with your IP, are typical VPN leaks.",
      examples: [["probe", "run the checks again, e.g. after turning a VPN on"]],
      notes: ["✓ is fine · ! is worth a look · · is for information"],
    },
    whois: {
      about: "Looks up who holds an IP address, an AS number or a domain, in the registries' RDAP records.",
      examples: [
        ["whois 1.1.1.1", "the block holding Cloudflare's resolver"],
        ["whois AS13335", "an autonomous system (a network)"],
        ["whois example.com", "a domain"],
      ],
    },
    check: {
      about:
        "Fetches a site from Cloudflare's edge and from your browser at the same time, then says whether it is down for everyone, only for you, or up but failing.",
      examples: [
        ["check example.com", "https is assumed"],
        ["check https://x.com/home", "a full address works too"],
      ],
      notes: ["Public sites only: local and private addresses are refused. Up to 20 checks a minute."],
    },
    ping: {
      about:
        "Sends small messages over a WebSocket to the nearest Cloudflare edge and times each round trip. Jitter, how much one trip differs from the next, matters more than the average for calls and games.",
      examples: [
        ["ping", "20 samples"],
        ["ping 50", "anywhere from 5 to 100"],
      ],
      notes: ["Ctrl+C stops it early. × in the chart is a sample that never came back."],
    },
    tls: {
      about:
        "The TLS handshake as the edge saw it. A post-quantum key exchange (ML-KEM) means traffic recorded today cannot be decrypted later by a quantum computer. The two hashes are your browser's TLS fingerprint.",
      examples: [
        ["tls", "the handshake"],
        ["pq", "the same"],
      ],
      notes: ["A recent Chrome or Firefox with a classical key exchange usually means antivirus or a corporate proxy is re-encrypting your traffic."],
    },
    headers: {
      about: "The request headers in the order your client sent them, and any a proxy added on the way: Via, Forwarded, extra X-Forwarded-For hops.",
      examples: [
        ["headers", "header order and proxy headers"],
        ["proxy", "the same"],
      ],
    },
    share: {
      about: "Saves these results (IP, location, probes, findings) as a read-only page and copies its link. The page deletes itself after the time you pick.",
      examples: [
        ["share", "keep it 7 days"],
        ["share 1d", "1 day; 30d works too"],
      ],
      notes: ["Anyone with the link sees your IP and location. Only this browser can delete it early."],
    },
    unshare: {
      about: "Deletes a report you shared from this browser, before it expires on its own.",
      examples: [
        ["unshare", "the latest one"],
        ["unshare <id>", "a specific one; Tab completes the ids"],
      ],
    },
    country: {
      about: "The name of the country or region your IP is placed in.",
      examples: [["country", "e.g. 🇯🇵 Japan (JP)"]],
    },
    curl: {
      about: "Commands that print your IP in a terminal, as plain text or as JSON.",
      examples: [["curl", "show them"]],
    },
    copy: {
      about: "Copies your IP address to the clipboard.",
      examples: [["copy", "copy the IP"]],
    },
    theme: {
      about: "Changes the colours: 18 editor and IDE themes, each in light and dark where it has both.",
      examples: [
        ["theme", "list the themes"],
        ["theme dracula", "switch to one"],
        ["theme pick", "preview them with ↑↓"],
        ["theme light", "light, dark or system"],
      ],
    },
    lang: {
      about: "Changes the interface language. Everything on screen follows, including what is already printed.",
      examples: [
        ["lang", "list the languages"],
        ["lang ja", "en · zh-Hant · zh-Hans · ja · ko"],
      ],
    },
    history: {
      about: "The commands you ran in this session. ↑ and ↓ in the input line walk through them.",
      examples: [["history", "the list"]],
    },
    clear: {
      about: "Clears the screen. Ctrl+L does the same.",
      examples: [
        ["clear", "clear the screen"],
        ["cls", "the same"],
      ],
    },
    about: {
      about: "What this site is, where each piece of data comes from, and what it is built with.",
      examples: [["about", "the sources"]],
    },
  }),
  tour: {
    step: (n: number, total: number, title: string) => `${n}/${total} · ${title}`,
    ended: "tour stopped · type {tour} to start again, or {help} for every command",
    steps: {
      welcome: {
        title: "welcome",
        body: "clairvoyance shows your connection the way the network sees it. This tour runs six commands and says what each result means. Press Enter for the next step, Esc to stop.",
      },
      whoami: {
        title: "who you are to the network",
        body: "Every site you visit sees this: your public IP, the place it is registered to and the network it belongs to. It comes straight from the Cloudflare edge that answered, so with a VPN you see the VPN, not you.",
      },
      probe: {
        title: "leaks",
        body: "Your browser now reaches out over IPv4 and IPv6 separately and reads its own clock and languages. If one leaves from somewhere else, or the clock disagrees with your IP, a VPN may be leaking. ✓ is fine, ! is worth a look.",
      },
      check: {
        title: "is it down, or just me?",
        body: "When a site won't load, {check} asks Cloudflare and your browser to fetch it at the same time. If Cloudflare gets through and you don't, the block is on your side: DNS, a firewall, an ad blocker or censorship.",
      },
      ping: {
        title: "latency and jitter",
        body: "Round trips to the nearest Cloudflare edge over a WebSocket. Jitter, how much each trip differs from the last, is what makes calls choppy, more than the average.",
      },
      tls: {
        title: "encryption",
        body: "How this connection is encrypted. A post-quantum key exchange means what is recorded today can't be decrypted by a future quantum computer. If a modern browser shows a classical one, something on the path may be re-encrypting it.",
      },
      headers: {
        title: "proxies",
        body: "The headers your browser sent, in order, and any a proxy added on the way. Most connections show none; corporate proxies and some VPNs announce themselves here.",
      },
      finish: {
        title: "that's the tour",
        body: "More to try: {whois 1.1.1.1} to see who owns an address, {share} to send these results as a link that expires, {lang} and {theme} for language and colours. {help <command>} explains any command; ⌘K opens the palette.",
      },
    },
  },
  whoami: {
    none: "no connection details: this page was not served by the edge",
    ip: "ip",
    location: "location",
    coords: "coords",
    timezone: "timezone",
    network: "network",
    edge: "edge",
    keyExchange: "key exchange",
    link: "link",
    unknown: "unknown",
    postQuantum: "post-quantum ✓",
    linkNote: "(edge estimate, no test run)",
  },
  whois: {
    usage: "usage: whois <ip|asn|domain>     e.g. whois 1.1.1.1 · whois AS13335 · whois example.com",
    invalid: (q: string) => `whois: "${q}" is not an IP address, an AS number or a domain name`,
    querying: "querying",
  },
  probe: {
    via: "via",
    browser: "browser",
    browserWhat: "time zone, languages, privacy signals",
    findings: "findings",
  },
  findings: {
    pq: (group: string) => `post-quantum key exchange (${group}): this session is safe from harvest-now-decrypt-later`,
    pqDowngrade: (group: string) =>
      `your browser offers post-quantum TLS by default, but this connection used ${group}: something between you and the edge may be re-encrypting your traffic (antivirus, corporate TLS inspection), or a policy turned it off`,
    classical: (group: string) => `classical key exchange (${group}): not post-quantum`,
    proxyHeaders: (parts: string) => `a proxy added headers before the edge saw this request: ${parts}`,
    http11: "this browser reached the edge over HTTP/1.1, which modern browsers rarely use on their own: a proxy may be in the path",
    tzMismatch: (browserZone: string, browserOffset: string, ipZone: string, ipOffset: string) =>
      `browser clock says ${browserZone} (${browserOffset}), your IP is placed in ${ipZone} (${ipOffset}): a VPN or proxy, or a travelling laptop`,
    tzMatch: (offset: string) => `browser time zone agrees with your IP's location (${offset})`,
    dualStack: "dual-stack: IPv4 and IPv6 both reach the internet",
    familySplit: (v4: string, v6: string) => `IPv4 leaves from ${v4} but IPv6 from ${v6}: one family may be bypassing your VPN`,
    noIpv6: "no IPv6 route: sites only ever see your IPv4 address",
    ipv6Only: "IPv6 only: no IPv4 route from this network",
    routeSplit: (page: string, probes: string) =>
      `this page was loaded from ${page}, the probes left from ${probes}: traffic to different hosts takes different routes (proxy rules?)`,
    and: " and ",
    warp: "Cloudflare WARP is on for this connection",
    webdriver: "navigator.webdriver is set: this browser is being automated",
    gpc: "Global Privacy Control is on",
  },
  tls: {
    none: "no connection details",
    protocol: "protocol",
    over: " over ",
    cipher: "cipher",
    keyExchange: "key exchange",
    postQuantum: "post-quantum ✓",
    classical: "classical",
    notReported: "not reported by the edge",
    hello: "hello",
    bytes: (n: string | number) => `${n} bytes`,
    ciphers: "ciphers sha1",
    extensions: "extensions sha1",
    unknown: "unknown",
    explain: "the two hashes are this browser build's TLS fingerprint: they change when software in the path re-encrypts the connection",
  },
  headers: {
    order: "header order as your client sent it",
    noOrder: "the edge did not report the header order for this request",
    onlyYou: "only your address (added by the edge)",
    none: "none",
    clean: "✓ no proxy headers: nothing between you and the edge announced itself",
  },
  check: {
    usage: "usage: check <url|host>     e.g. check example.com · check https://x.com/home",
    invalid: (input: string) => `check: "${input}" is not a public http(s) address`,
    edge: "edge",
    you: "you",
    fromCloudflare: (host: string) => `fetching ${host} from Cloudflare`,
    fromBrowser: (host: string) => `fetching ${host} from this browser`,
    from: (colo: string) => ` · from ${colo}`,
    redirects: (n: number) => ` after ${n} redirect${n > 1 ? "s" : ""}`,
    reachable: "reachable",
    overHttps: " (over https)",
    blocked: "blocked or unreachable from this network",
    up: (host: string, colo: string) => `✓ up: ${host} answers Cloudflare${colo ? ` (${colo})` : ""} and this browser`,
    justYou: (host: string) =>
      `! just you: ${host} answers Cloudflare but not this browser. Look at DNS filtering, a firewall, an ad blocker, VPN rules or network censorship.`,
    serverError: (status: number) => `! the server is up but failing: HTTP ${status} for everyone`,
    edgeFailed: "· the edge check could not run; only your side is known",
    blockedFromCloudflare: (colo: string | null) =>
      `· reachable for you, not from Cloudflare's network: the site may block data-centre traffic or ${colo ?? "this region"}`,
    down: (host: string) => `✗ down for everyone from here: neither Cloudflare nor this browser reached ${host}`,
  },
  ping: {
    label: "ping",
    via: (colo: string) => `websocket · edge ${colo}`,
    min: "min",
    avg: "avg",
    max: "max",
    jitter: "jitter",
    loss: "loss",
    noSocket: "could not open a WebSocket to the edge",
  },
  share: {
    usage: "usage: share [1d|7d|30d]   (default 7d)",
    nothing: "nothing to share: no connection details",
    saving: (days: number) => `saving a read-only report for ${days} day${days > 1 ? "s" : ""}`,
    copied: "link copied",
    link: "link",
    expires: "expires",
    warning: (id: string) => `! anyone with the link sees your IP and location until then · unshare ${id} removes it now`,
  },
  unshare: {
    none: "no shared reports from this browser",
    notYours: (id: string) => `unshare: ${id} was not shared from this browser`,
    deleted: (id: string) => `deleted report ${id}`,
    expired: (id: string) => `report ${id} had already expired`,
  },
  misc: {
    unknown: "unknown",
    nothingToCopy: "nothing to copy",
    copied: (ip: string) => `copied ${ip}`,
    plain: "plain",
    json: "json",
  },
  theme: {
    mode: (mode: string) => `mode: ${mode}`,
    onlyVariant: (name: string, dark: boolean) => `  (${name} has only a ${dark ? "dark" : "light"} variant)`,
    unknown: (arg: string) => `theme: no theme called "${arg}". Run theme to list them.`,
    set: (name: string) => `theme: ${name}`,
    hint: "theme <name> to switch · theme pick for a live preview · theme light|dark|system for the mode",
  },
  lang: {
    unknown: (arg: string) => `lang: no language called "${arg}"`,
    set: (name: string) => `language: ${name}`,
    hint: "lang <code> to switch · everything on screen follows, including what is already printed",
  },
  about: {
    title: "clairvoyance · an IP and network toolbox that runs on Cloudflare Workers",
    you: "you",
    youWhat: "request.cf on the edge that answered: no geolocation database",
    probes: "/cdn-cgi/trace on 1.0.0.1 and 2606:4700:4700::1111",
    whois: "RDAP, bootstrapped by rdap.org",
    check: "a fetch from the Worker at your edge, compared with one from this browser",
    ping: "WebSocket echo in the Worker at your edge",
    share: "Workers KV, each report expiring on its own",
    stack: "stack",
    stackWhat: "AshlarJS + AshlarUI on Solid 2 · two Workers joined by a service binding",
  },
  report: {
    shared: (id: string) => `shared report ${id}`,
    taken: (created: string, expires: string) => `taken ${created} · expires ${expires} · read-only`,
    notProbed: "not probed",
    frame: (id: string) => `report ${id} — read-only`,
    runYourOwn: "run your own check →",
    notFound: (id: string) => `report ${id}: not found`,
    gone: "it expired, was deleted by whoever shared it, or never existed.",
  },
  notFound: {
    noSuchFile: (path: string) => `cd: no such file or directory: ${path}`,
  },
};

export type Messages = typeof en;
