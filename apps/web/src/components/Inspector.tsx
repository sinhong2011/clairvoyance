import { SegmentedControl } from "@ashlar-ui/ui/components/segmented-control";
import { CheckIcon, CopyIcon } from "@ashlar-ui/ui/icons";
import { cn } from "@ashlar-ui/ui/lib/utils";
import { hasProxyEvidence, type Connection } from "@clairvoyance/core";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { countryName, flag, formatBps } from "../lib/format";
import { errorText, locale, t } from "../lib/i18n";
import type { BrowserInfo, ProbeState } from "../lib/probe";

type Row = { label: string; value: string | null; hint?: string; tone?: "ok" | "warn" | "err" | "dim" };

/*
 * The right-hand panel, laid out like a design tool's properties panel:
 * small-caps section heads, label/value rows, click a value to copy it.
 */
export function Inspector(props: {
  connection: Connection | null;
  v4: ProbeState;
  v6: ProbeState;
  /** Partial for a shared report, which keeps only some browser fields. */
  browser: Partial<BrowserInfo> | null;
  class?: string;
}) {
  const [view, setView] = createSignal<"fields" | "json">("fields");
  // New objects only when the language changes, not on every render.
  const viewOptions = createMemo(() => [
    { value: "fields" as const, label: t().inspector.fields },
    { value: "json" as const, label: "JSON" },
  ]);
  // Country names come from Intl, which can differ between the edge and the
  // browser, so they appear once hydrated and the first render matches.
  const [mounted, setMounted] = createSignal(false);
  onSettled(() => {
    setMounted(true);
  });

  const sections = (): Array<{ title: string; rows: Row[] }> => {
    const m = t();
    const i = m.inspector;
    const probeRow = (label: string, p: ProbeState): Row => {
      if (p.status === "ok") return { label, value: p.trace.ip, hint: `${flag(p.trace.loc)} ${p.trace.colo ?? ""} · ${p.trace.ms}ms`, tone: "ok" };
      if (p.status === "fail") return { label, value: null, hint: p.error === "unreachable" ? m.errors.noRoute : errorText(p.error, m), tone: "dim" };
      return { label, value: null, hint: p.status === "running" ? i.probing : i.notProbed, tone: "dim" };
    };
    const c = props.connection;
    const loc = c?.location;
    const country = loc?.country ?? null;
    return [
      {
        title: i.identity,
        rows: [
          { label: i.address, value: c?.ip || null, hint: c?.family ? `IPv${c.family}` : undefined },
          probeRow("IPv4", props.v4),
          probeRow("IPv6", props.v6),
        ],
      },
      {
        title: i.location,
        rows: [
          { label: i.country, value: country ? `${flag(country)} ${mounted() ? countryName(country, locale()) : country}` : null },
          { label: i.region, value: loc?.region ?? null },
          { label: i.city, value: loc?.city ?? null, hint: loc?.postalCode ?? undefined },
          {
            label: i.coords,
            value: loc?.latitude != null && loc?.longitude != null ? `${loc.latitude.toFixed(3)}, ${loc.longitude.toFixed(3)}` : null,
          },
          { label: i.timezone, value: loc?.timezone ?? null },
        ],
      },
      {
        title: i.network,
        rows: [
          { label: i.asn, value: c?.network.asn ? `AS${c.network.asn}` : null },
          { label: i.operator, value: c?.network.organization ?? null },
        ],
      },
      {
        title: i.edge,
        rows: [
          { label: i.dataCentre, value: c?.edge.colo ?? null },
          { label: i.protocol, value: c?.edge.httpProtocol ?? null },
          { label: "TLS", value: c?.edge.tlsVersion ?? null, hint: c?.edge.tlsCipher ?? undefined },
          {
            label: i.rtt,
            value: c?.edge.tcpRtt != null ? `${c.edge.tcpRtt} ms` : c?.edge.quicRtt != null ? `${c.edge.quicRtt} ms` : null,
            hint: c?.edge.tcpRtt != null ? "TCP" : c?.edge.quicRtt != null ? "QUIC" : i.notMeasured,
          },
          {
            label: i.link,
            value: c?.edge.deliveryRateBps ? `~${formatBps(c.edge.deliveryRateBps)}` : null,
            hint: c?.edge.deliveryRateBps ? i.edgeEstimate : i.notReported,
          },
        ],
      },
      {
        title: i.security,
        rows: [
          {
            label: i.keyExchange,
            value: c?.tls?.keyExchange ?? null,
            hint: c?.tls?.postQuantum ? i.postQuantum : c?.tls?.postQuantum === false ? i.classical : i.notReported,
            tone: c?.tls?.postQuantum ? "ok" : c?.tls?.postQuantum === false ? "warn" : undefined,
          },
          { label: i.fingerprint, value: c?.tls?.ciphersSha1 ?? null, hint: c?.tls?.extensionsSha1 ? `ext ${c.tls.extensionsSha1}` : undefined },
          {
            label: i.proxy,
            value: c ? (c.proxy && hasProxyEvidence(c.proxy) ? i.headersFound : i.noneSeen) : null,
            hint: c?.proxy?.via ?? (c?.proxy?.forwardedFor.length ? `XFF ${c.proxy.forwardedFor.join(", ")}` : undefined),
            tone: c?.proxy && hasProxyEvidence(c.proxy) ? "warn" : undefined,
          },
        ],
      },
      {
        title: i.browser,
        rows: [
          { label: i.timezone, value: props.browser?.timezone ?? null },
          { label: i.languages, value: props.browser?.languages?.join(", ") || null },
          { label: i.platform, value: props.browser?.platform ?? null },
          { label: i.screen, value: props.browser?.screen ?? null },
          { label: "GPC", value: props.browser?.gpc === undefined ? null : props.browser.gpc ? i.on : i.off },
        ],
      },
    ];
  };

  const json = () =>
    JSON.stringify(
      {
        connection: props.connection,
        probes: { ipv4: props.v4, ipv6: props.v6 },
        browser: props.browser,
      },
      null,
      2,
    );

  return (
    <aside class={cn("flex min-h-0 flex-col bg-background", props.class)} aria-label={t().inspector.title}>
      <div class="flex h-10 shrink-0 items-center justify-between border-b border-border-subtle px-3">
        <span class="text-ui-sm font-medium">{t().inspector.title}</span>
        <SegmentedControl
          size="xs"
          ariaLabel={t().inspector.view}
          value={view()}
          onChange={(v) => setView(v)}
          options={viewOptions()}
        />
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <Show
          when={view() === "fields"}
          fallback={<pre class="term p-3 text-ui-xs whitespace-pre-wrap break-all text-muted-foreground">{json()}</pre>}
        >
          <For each={sections()}>
            {(section) => (
              <section class="border-b border-border-subtle px-3 pt-2.5 pb-2 last:border-b-0">
                <h2 class="mb-1 text-ui-2xs font-semibold tracking-wider text-muted-foreground uppercase">{section.title}</h2>
                <dl>
                  <For each={section.rows}>{(row) => <InspectorRow row={row} />}</For>
                </dl>
              </section>
            )}
          </For>
        </Show>
      </div>
    </aside>
  );
}

function InspectorRow(props: { row: Row }) {
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const copy = async () => {
    if (!props.row.value) return;
    await navigator.clipboard.writeText(props.row.value);
    setCopied(true);
    clearTimeout(timer);
    timer = setTimeout(() => setCopied(false), 1200);
  };
  const toneClass: Record<NonNullable<Row["tone"]>, string> = {
    ok: "text-success-text",
    warn: "text-warning-text",
    err: "text-destructive-text",
    dim: "text-muted-foreground",
  };
  return (
    <div class="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-2 py-0.5">
      <dt class="truncate pt-0.5 text-ui-xs text-muted-foreground">{props.row.label}</dt>
      <dd class="min-w-0">
        <Show
          when={props.row.value}
          fallback={<span class="block px-1.5 py-0.5 font-mono text-ui-xs text-fg-tertiary">{props.row.hint ?? "—"}</span>}
        >
          {(value) => (
            <button
              type="button"
              onClick={copy}
              aria-label={t().inspector.copy(props.row.label, value())}
              class="group/value flex w-full min-w-0 items-start gap-1.5 rounded-inner px-1.5 py-0.5 text-start transition-colors duration-instant hover:bg-fill-hover focus-key:focus-border"
            >
              <span class="min-w-0 flex-1">
                <span class={cn("block font-mono text-ui-xs break-all text-foreground", props.row.tone && props.row.tone !== "dim" && toneClass[props.row.tone])}>
                  {value()}
                </span>
                <Show when={props.row.hint}>
                  <span class="block truncate font-mono text-ui-2xs text-muted-foreground">{props.row.hint}</span>
                </Show>
              </span>
              <span class="mt-0.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-instant group-hover/value:opacity-100 group-focus-visible/value:opacity-100">
                {copied() ? <CheckIcon size={12} class="text-success-text" /> : <CopyIcon size={12} />}
              </span>
            </button>
          )}
        </Show>
      </dd>
    </div>
  );
}

