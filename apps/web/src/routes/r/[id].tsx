import { WindowFrame, WindowFrameActions, WindowFrameBar, WindowFrameBody, WindowFrameTitle } from "@ashlar-ui/ui/components/window-frame";
import type { Report } from "@clairvoyance/core";
import { Meta, Title } from "@solidjs/meta";
import { type RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { ssr } from "ashlarjs";
import { createMemo, For, Show } from "solid-js";
import { Inspector } from "../../components/Inspector";
import { flag } from "../../lib/format";
import { errorText, t } from "../../lib/i18n";
import { getReport, toProbeState } from "../../lib/report";

export const route = defineFileRoute("/r/:id", {
  info: ssr(),
  preload: ({ params }) => void getReport(params.id),
});

const toneClass = (tone: string) => (["ok", "warn", "err", "info", "dim"].includes(tone) ? `tone-${tone}` : undefined);
const mark = (tone: string) => (tone === "ok" ? "✓" : tone === "warn" ? "!" : "·");
// The same text on the server and in the browser, whatever their Intl data: 2026-12-15 15:00 UTC.
const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

function Transcript(props: { report: Report }) {
  const r = () => props.report;
  const c = () => props.report.connection;
  const rows = (): Array<[string, string]> => {
    const m = t().whoami;
    return [
      [m.ip, `${c().ip}${c().family ? `  (IPv${c().family})` : ""}`],
      [m.location, `${flag(c().location.country)} ${[c().location.city, c().location.region, c().location.country].filter(Boolean).join(", ")}`.trim()],
      [m.timezone, c().location.timezone ?? m.unknown],
      [m.network, c().network.asn ? `AS${c().network.asn}  ${c().network.organization ?? ""}`.trim() : m.unknown],
      [m.edge, [c().edge.colo, c().edge.httpProtocol, c().edge.tlsVersion].filter(Boolean).join(" · ") || m.unknown],
      ...(c().tls?.keyExchange
        ? ([[m.keyExchange, `${c().tls.keyExchange}${c().tls.postQuantum ? `  ${m.postQuantum}` : ""}`]] as Array<[string, string]>)
        : []),
    ];
  };
  const probe = (label: string, p: Report["probes"]["ipv4"]) =>
    p.status === "ok" ? (
      <div>
        <span class="tone-ok">✓</span> {label} <span class="tone-ok">{p.ip}</span>
        <span class="tone-dim">
          {"  "}
          {[`${flag(p.loc)} ${p.loc ?? "?"}`, p.colo, `${p.ms}ms`].filter(Boolean).join(" · ")}
        </span>
      </div>
    ) : (
      <div>
        <span class={p.status === "fail" ? "tone-err" : "tone-dim"}>{p.status === "fail" ? "✗" : "·"}</span> {label}{" "}
        <span class="tone-dim">{p.status === "fail" ? (p.error === "unreachable" ? t().errors.noRoute : errorText(p.error, t())) : t().report.notProbed}</span>
      </div>
    );
  return (
    <div class="term min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-4 sm:px-5">
      <p>
        <span class="tone-prompt font-semibold">◉ clairvoyance</span> <span class="tone-dim">{t().report.shared(r().id)}</span>
      </p>
      <p class="tone-dim">{t().report.taken(when(r().createdAt), when(r().expiresAt))}</p>
      <p class="mt-3">
        <span class="tone-prompt">visitor@{c().edge.colo?.toLowerCase() ?? "edge"}</span> <span class="tone-info">~</span> <span class="tone-dim">%</span> whoami
      </p>
      <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch]">
        <For each={rows()}>
          {(row) => (
            <>
              <span class="tone-dim whitespace-pre">{row[0]}</span>
              <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{row[1]}</span>
            </>
          )}
        </For>
      </div>
      <p class="mt-3">
        <span class="tone-prompt">visitor@{c().edge.colo?.toLowerCase() ?? "edge"}</span> <span class="tone-info">~</span> <span class="tone-dim">%</span> probe
      </p>
      {probe("ipv4", r().probes.ipv4)}
      {probe("ipv6", r().probes.ipv6)}
      <Show when={r().findings.length}>
        <p class="tone-dim mt-3">{t().probe.findings}</p>
        <For each={r().findings}>
          {(f) => (
            <p class={`whitespace-pre-wrap ${toneClass(f.tone) ?? ""}`}>
              {mark(f.tone)} {f.text}
            </p>
          )}
        </For>
      </Show>
      <p class="mt-4">
        <a href="/" class="tone-info underline underline-offset-4">
          {t().report.runYourOwn}
        </a>
      </p>
    </div>
  );
}

export default function ReportPage(props: RouteProps<typeof route>) {
  const report = createMemo(() => getReport(props.params.id));
  return (
    <div class="canvas flex min-h-svh flex-col">
      <Meta name="robots" content="noindex" />
      <main class="flex min-h-0 flex-1 flex-col p-2 sm:p-6 lg:p-8">
        <Show
          when={report()}
          fallback={
            <div class="term mx-auto mt-[12vh] w-full max-w-lg rounded-2xl bg-background p-5 shadow-xl">
              <Title>{`${t().meta.reportNotFound} · clairvoyance`}</Title>
              <p class="tone-err">{t().report.notFound(props.params.id)}</p>
              <p class="tone-dim">{t().report.gone}</p>
              <p class="mt-3">
                <a href="/" class="tone-info underline underline-offset-4">
                  {t().report.runYourOwn}
                </a>
              </p>
            </div>
          }
        >
          {(r) => (
            <>
              <Title>{`${t().meta.report(r().id)} · clairvoyance`}</Title>
              <WindowFrame class="mx-auto flex h-[calc(100svh-1rem)] max-h-[60rem] min-h-[34rem] w-full max-w-7xl sm:h-[calc(100svh-3rem)] lg:h-[calc(100svh-4rem)]">
                <WindowFrameBar>
                  <WindowFrameTitle align="center" class="flex items-center gap-1.5">
                    <img src="/favicon.svg" alt="" class="size-3.5 shrink-0 rounded-[3px]" />
                    <span class="truncate">{t().report.frame(r().id)}</span>
                  </WindowFrameTitle>
                  <WindowFrameActions>
                    <a
                      href="/"
                      class="flex h-6 items-center rounded-md px-1.5 text-ui-xs text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border"
                    >
                      clairvoyance →
                    </a>
                  </WindowFrameActions>
                </WindowFrameBar>
                <WindowFrameBody class="flex flex-col">
                  <div class="flex min-h-0 flex-1 flex-col md:flex-row">
                    <Transcript report={r()} />
                    <Inspector
                      connection={r().connection}
                      v4={toProbeState(r().probes.ipv4)}
                      v6={toProbeState(r().probes.ipv6)}
                      browser={r().browser}
                      class="max-h-[45%] border-t border-border-subtle md:max-h-none md:w-80 md:border-t-0 md:border-s lg:w-88"
                    />
                  </div>
                </WindowFrameBody>
              </WindowFrame>
            </>
          )}
        </Show>
      </main>
    </div>
  );
}
