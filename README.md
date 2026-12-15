# clairvoyance

An IP and network toolbox with a terminal for a UI, on two Cloudflare Workers.

```
apps/web       AshlarJS (Solid 2) + AshlarUI: the terminal page, server-rendered per request
apps/api       Plain Worker: curl endpoint, RDAP whois, cron for dataset refresh (phase 2)
packages/core  Shared, runtime-free logic: request.cf → Connection, input parsing, API types
```

```
browser ──► clairvoyance-web ──(service binding env.API)──► clairvoyance-api ──► rdap.org …
            /           SSR, IP in the first paint (request.cf)
            /ip         plain-text IP for curl
            /api/ip     JSON, answered locally (keeps the request's own cf object)
            /api/*      everything else, forwarded to the API Worker
```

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

## Terminal commands

`help` · `whoami` · `probe` · `whois <ip|asn|domain>` · `country` · `curl` · `copy` ·
`theme` · `history` · `clear` · `about` — plus ⌘K palette, ↑↓ history, Tab completion,
Ctrl+C cancel, Ctrl+L clear.

## Next (phase 2)

- D1/R2 datasets on the cron in `apps/api` (CAIDA AS orgs and relationships, PeeringDB, IEEE OUI, MaxMind ASN/Country)
- ASN profile, MAC lookup, bulk lookup, Globalping latency/MTR, censorship check (OONI), service status
- Narrow Tailwind's `@source` to the AshlarUI components in use (CSS is 58 kB gzip today)
