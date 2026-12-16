# clairvoyance

**See your connection the way the network does.** An IP and network toolbox with a terminal for a UI, on two Cloudflare Workers.

**Live: <https://clairvoyance.ashlarui.com>** · no sign-up, nothing to install (though it installs as an app)

- **Who you look like:** your IP, ISP, location and Cloudflare edge as the server sees them (`whoami`), and everything on one screen in neofetch style (`fetch`).
- **Leaks & recon:** WebRTC, DNS and browser fingerprint tests (`privacy`), attacker-view browser recon with a stealth grade and open-port check (`hackme`), post-quantum TLS (`tls`), proxy and VPN headers (`headers`).
- **Speed and Wi-Fi:** a speed test with bufferbloat, a Wi-Fi checkup that grades latency, jitter and loss, a live monitor to walk around with, and a Wi-Fi QR code maker (`speed`, `wifi`).
- **Around the world:** ping and traceroute from probes on every continent (`gping`, `trace`), whois over RDAP, and "down for everyone or just me?" (`check`).
- **Censorship:** can this browser reach Google, YouTube, ChatGPT and 14 more (`reach`).
- **Made to be shared:** `share` makes an expiring read-only link, `fetch --no-ip` hides every address for a screenshot.
- 5 languages, 18 editor themes, 13 monospace fonts, works offline as a PWA. Most measurements go straight from your browser to Cloudflare or Globalping, not through our Workers.

```
apps/web       AshlarJS (Solid 2) + AshlarUI: the terminal page, server-rendered per request
apps/api       Plain Worker: RDAP whois, edge reachability check, WebSocket ping, shared reports (KV), cron (phase 2)
packages/core  Shared, runtime-free logic: request.cf → Connection, input parsing, API types
```

```
browser ──► clairvoyance-web ──(service binding env.API)──► clairvoyance-api ──► rdap.org …
            /           SSR, IP in the first paint (request.cf)
            /ip         plain-text IP for curl
            /api/ip     JSON, answered locally (keeps the request's own cf object)
            /r/:id      a shared report, server-rendered read-only (noindex)
            /api/*      everything else, forwarded to the API Worker:
                          GET  /api/whois?q=           RDAP, summarised
                          GET  /api/check?url=         fetch a site from the edge (rate limited)
                          GET  /api/ws/ping            WebSocket echo for latency and jitter
                          POST /api/report             save a report, 1/7/30 days (rate limited)
                          GET|DELETE /api/report/:id   read it, or delete it with its token
```

The API Worker's bindings: `REPORTS` (KV; each report has its own `expirationTtl`) and
`LIMITS` (Rate Limiting, 20 requests a minute per IP, shared by check and report).

## Develop

Needs Node 24 and pnpm 12 (`mise.toml`).

```sh
pnpm install     # also clones AshlarUI at the pinned commit into apps/web/.ashlar-ui
pnpm dev         # both Workers; web on :5173 (or the next free port), api on :8787
pnpm test        # core + api (in workerd) + web unit tests
pnpm typecheck
pnpm build
```

The two dev servers find each other through Cloudflare's local dev registry, so `env.API`
works locally as long as both are running. To use a local AshlarUI checkout instead of the
pin: `rm -rf apps/web/.ashlar-ui && ln -s /path/to/ashlar-ui apps/web/.ashlar-ui`.

## Deploy

```sh
pnpm deploy      # api first (the web Worker binds to it), then web
```

Both use the `cf` CLI (`cf auth login` once). Custom domains go in each
`cloudflare.config.ts` (`domains: [...]`).

CI (`.github/workflows/ci.yml`) builds, typechecks, tests and dry-run deploys every
pull request, and deploys every push to `main`. It needs two repository secrets:
`CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (the "Edit Cloudflare Workers"
token template).

## Terminal commands

`help [command]` · `tour` · `whoami` · `fetch [--no-ip] [--copy]` · `probe` · `whois <ip|asn|domain>` · `check <url>` · `ping [n]` · `speed [quick]` · `hackme [--no-ip | ports [ipv4]]` · `wifi [speed|bloat|monitor|qr|pass|captive]` · `reach` · `gping [host] [from <place>]` · `trace [host] [from <place>]` · `tls` ·
`headers` · `share [1d|7d|30d]` · `unshare [id]` · `country` · `curl` · `copy` · `theme` ·
`lang [code]` · `privacy` · `webrtc` · `dns` · `fingerprint` · `font` · `install` · `history` · `clear` · `about` — plus ⌘K palette, ↑↓ history, Tab completion, Ctrl+C cancel,
Ctrl+L clear.

`tour` runs the main commands one at a time with a short explanation of each result (Enter
for the next step, Esc to stop). `help <command>` explains a command with examples; the texts
live in each catalog's `detail` and `tour`.

There is no page header: the window's title bar holds the name, the command palette and
the light/dark toggle, and the status line holds font, language and theme.

What the Cloudflare-specific ones read:

- `tls`: `request.cf.tlsClientKeyExchangeGroup` (post-quantum when it is an ML-KEM hybrid
  such as `X25519MLKEM768`), the ClientHello cipher and extension hashes, and its length. A
  Chrome 131+ or Firefox 132+ that arrives with a classical group gets a warning: something
  in the path may be re-encrypting. JA3/JA4 are Bot Management (Enterprise) only, so unused.
- `headers`: the header order the client sent (`cf.requestHeaderNames`) and any proxy
  headers (Via, Forwarded, extra X-Forwarded-For hops, X-Client-IP …).
- `whoami` and the inspector also show `cf.clientQuicRtt` and the edge's passive bandwidth
  estimate (`cf.edgeL4.deliveryRate`). No test traffic is sent for it.
- `check`: the API Worker fetches the site from its colo (redirects followed by hand and each
  hop re-checked, private and local targets refused) while the browser tries it too, then
  says "up", "just you", "server failing", "blocked from Cloudflare" or "down for everyone".
- `ping`: WebSocket round trips to the nearest edge with min/avg/max, jitter and loss, and a
  sparkline. The echo runs in the Worker itself, not a Durable Object, because a Durable
  Object lives in one place and would measure the distance to it instead.
- `speed`: Cloudflare's own test endpoints on `speed.cloudflare.com` (`__down`, `__up`),
  called from the browser. They send `Timing-Allow-Origin: *`, so Resource Timing gives each
  request's timeline, and `Server-Timing` lets idle latency leave out the server's own time.
  Files grow (100 kB → 100 MB down, → 25 MB up) until a transfer is long enough to time; the
  speed is the 90th percentile of those, as Cloudflare reports it. Latency is sampled again
  during the downloads to show bufferbloat. `speed quick` stays under about 40 MB for metered
  connections.
- `hackme` (also `recon`, `audit`): attacker's-eye recon of everything a page can silently read
  without asking — hardware, GPU, battery, camera/mic counts, pre-granted permissions, storage
  quota, privacy flags, fingerprint stability and leaks — scored A to F with hardening tips.
  Plain `hackme` runs 100% locally and sends nothing anywhere (`--no-ip` hides your IP for a
  screenshot). `hackme ports [ipv4]` calls Shodan's public InternetDB (`internetdb.shodan.io`,
  CORS open, no API key) straight from the browser to list passively observed open ports,
  services, tags and known CVEs; nothing goes through our Workers.
- `wifi`: a browser cannot read the network name, signal strength or channel, so it measures
  what you feel instead. Plain `wifi` sends 30 empty requests to `speed.cloudflare.com` and
  grades the link A to F by its worst of latency, jitter and loss, with Chrome and Android's
  link type and downlink hint when the browser gives them. `wifi speed` and `wifi bloat` reuse
  the speed test (`bloat` is the quick plan, which reads latency under load); `wifi monitor [n]`
  probes once a second for up to ten minutes and draws the line, so walking around the house
  shows where the Wi-Fi drops; `wifi captive` checks that real HTTPS answers come through
  (a browser cannot see a login page itself). `wifi qr <ssid> [password]` builds a `WIFI:` QR
  code as an SVG (`uqr`) and `wifi pass [length]` makes a random password (rejection sampling,
  no look-alike characters). The QR and the password are made in the browser and never sent;
  none of `wifi` goes through our Workers.
- `reach`: no-cors requests from the browser for something tiny on 17 sites (Google, YouTube,
  ChatGPT, Claude, GitHub, X, Telegram …, with Baidu and Bilibili as a mainland China
  reference). Any HTTP answer counts as reachable; only a network-level failure is a block.
  Most of the list blocked while the Chinese sites answer reads as the Great Firewall.
- `fetch` (also `neofetch`): everything above on one screen beside the logo, neofetch style:
  address, network, location, edge, TLS, browser and OS (from the user agent), screen, GPU,
  browser ID, theme and font, with a row of the theme's colours. It sends nothing; it only shows
  what the other checks already found. `--no-ip` hides every address for a screenshot, and
  `--copy` copies it as aligned text with a block-character eye.
- `gping` / `trace`: not Cloudflare. The browser calls the [Globalping](https://globalping.io)
  API directly (it allows CORS), so each visitor spends their own allowance of 250 probe runs
  an hour. `gping` pings from nine probes spread over the continents, `trace` runs an MTR from
  one; both default to the visitor's own IP, and `from` takes a city, country, continent, ASN or
  cloud region (`gping 1.1.1.1 from Tokyo, DE`). Results are polled every 500 ms and drawn as
  they arrive.
- `share`: stores a trimmed copy of the session (IP, location, probes, findings) for 1, 7 or
  30 days and copies the `/r/:id` link. The delete token stays in this browser's
  `localStorage` (`clairvoyance:reports`); `unshare` uses it.

## Languages

English, 繁體中文 (`zh-Hant`), 简体中文 (`zh-Hans`), 日本語 (`ja`) and 한국어 (`ko`). The server
picks one per request: `?lang=` first, then the `lang` cookie, then `Accept-Language`
(Taiwan, Hong Kong and Macau get Traditional Chinese). It renders in that language and puts it
in `<html lang>`, which the browser starts from, so hydration matches. Switching (the header
button in the status line, ⌘K → Language, or `lang ja`) sets the cookie and re-renders
everything at once, terminal output included: commands print views that take the messages
(`(m) => m.whois.usage`), and the terminal hands them the active language as it renders.

Messages live in `apps/web/src/lib/i18n/`: `en.ts` defines every key, and the other
catalogs are typed against it, so a missing key fails `pnpm typecheck`. Shared reports keep
their findings in the language they were taken in. Command names, whois data and API error
details that the client does not know stay in English.

## Themes

18 editor and IDE themes, 29 variants: Ashlar (default), VS Code, GitHub, JetBrains, Darcula,
Xcode, One, Dracula, Monokai, Mariana, Solarized, Nord, Catppuccin, Gruvbox, Tokyo Night,
Rosé Pine, Night Owl and Ayu. Pick one from the palette button (live preview with ↑↓, Esc
reverts), the status line, ⌘K → Color theme, or the terminal: `theme`, `theme dracula`,
`theme light|dark|system`.

A theme is twelve source colours in `apps/web/src/lib/themes.ts`; `styles.css` derives
AshlarUI's whole token set from them, so components, terminal ANSI colours and the
inspector all follow. Families with a light and a dark variant follow the light/dark
toggle; a single-variant theme hides it. The choice is applied by an inline script
before first paint and stored in `localStorage` (`editor-theme`, `theme`).

## Privacy tests

All three run in the browser; `privacy` runs them together, the inspector's Privacy section
shows the results, and its Run button starts one that has not run. All their words are in the five catalogs (`privacy`, `font`, `seo`, `mobile`).

- `webrtc`: opens a throwaway peer connection and reads its ICE candidates (STUN at
  stun.cloudflare.com and stun.l.google.com). A public address that none of the page's own
  requests left from is a VPN leak; a LAN address not hidden behind an mDNS name is reported
  too. It also runs with `probe` on page load.
- `dns`: looks up random hostnames under surfsharkdns.com and ipleak.net (both allow
  cross-origin reads) and lists the resolvers their DNS servers saw, compared with your IP's
  country and network. A Worker cannot run an authoritative DNS server, hence the third
  parties; because of them, this test only runs when asked for.
- `fingerprint`: canvas, WebGL, audio, fonts, screen and hardware readings, hashed into one id
  in the browser and never sent. It notices canvas noise (fingerprinting protection).

## Fonts

Maple Mono is the default terminal font. `font` lists the built-in fonts (Maple Mono, Geist
Mono, JetBrains Mono, Fira Code, Cascadia Code, Monaspace Neon, Iosevka, Victor Mono, Commit
Mono, IBM Plex Mono, Source Code Pro, Martian Mono, system mono); `font jetbrains`,
`font "Berkeley Mono"` (any font installed on the machine), `font size 14`,
`font ligatures on`, `font pick` (live preview) and `font reset`. The font is self-hosted
through Fontsource; only Maple Mono and Geist ship in the main stylesheet, the others'
`@font-face` rules load the first time someone picks or lists fonts. The choice is stored
in `localStorage` (`term-font`) and applied before first paint.

## SEO

The home page renders a descriptive title, description, canonical URL, Open Graph and Twitter
cards (`public/og.png`) and WebApplication JSON-LD on the server, in the request's language (`seo.*` in the catalogs). Once it is mounted, the tab
title switches to the visitor's IP, except for crawlers. `/robots.txt`, `/sitemap.xml` and
`/llms.txt` are endpoints. Set `VITE_SITE_ORIGIN` at build time to pin canonical URLs to one
domain; without it they use the request's origin.

## Mobile

Below `md` the terminal and the inspector are tabs that each fill the window, and on touch
screens a key bar sits above the keyboard: Tab, ↑, ↓, ^C, clear, and quick commands
(`whoami`, `fetch`, `probe`, `privacy`, `hackme`, `dns`, `fingerprint`, `check`, `wifi`, `speed`, `reach`, `ping`, `gping`, `trace`,
`tls`, `help`). Its
buttons never take focus from the input, so the keyboard stays up. The window follows
`visualViewport` (iOS keeps the layout viewport when the keyboard opens) and the viewport
asks Android to resize for the keyboard; safe-area insets keep it clear of the notch and the
home indicator. The command line is 16px on touch screens so iOS does not zoom into it, and
nothing takes focus on load, so the keyboard does not cover the first results.

## Installing it (PWA)

`ashlar({ pwa })` in `apps/web/vite.config.ts` writes the manifest and the service worker;
`Document.tsx` links them.

- **Manifest:** icons (`any`, and a full-bleed `maskable` one for Android), screenshots for
  Chrome's install dialog, and shortcuts on the icon (`speed`, `reach`, `privacy`). A shortcut
  opens `/?run=<command>`. Opened as an app the command runs; in a browser tab, where anyone
  could have sent the link, it only waits on the command line. Only commands that share
  nothing and take no arguments are allowed.
- **iOS:** an `apple-touch-icon`, and launch screens for every iPhone and iPad size, both
  orientations on iPad, light and dark (`public/splash/`, linked from `src/lib/splash.ts`).
- **Service worker:** it precaches the app's scripts, styles and icons (about 1.3 MB). Fonts,
  launch screens and screenshots load when used and are cached then. The home page is never
  answered from a cache: it shows the visitor's own connection, so it is sent
  `Cache-Control: private, no-store` and the worker waits for the network
  (`networkTimeoutSeconds: 0`). Offline, it shows `public/offline.html`: plain HTML in the
  visitor's language that reloads when the network is back.
- **`install`:** the browser's install prompt where there is one (Chrome, Edge, Samsung
  Internet), otherwise where the button is (iPhone and iPad: Share → Add to Home Screen; Safari
  on a Mac: File → Add to Dock), plus whether offline is ready.

`node scripts/pwa-assets.mjs` redraws the icons and launch screens from `public/favicon.svg`
with headless Chrome (it needs `playwright-core`; see the script).

## Next (phase 2)

- D1/R2 datasets on the cron in `apps/api` (CAIDA AS orgs and relationships, PeeringDB, IEEE OUI, MaxMind ASN/Country)
- ASN profile, MAC lookup, bulk lookup, censorship check (OONI), service status
- Narrow Tailwind's `@source` to the AshlarUI components in use (CSS is 58 kB gzip today)

## License

[MIT](LICENSE)
