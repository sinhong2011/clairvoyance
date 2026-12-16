// The fetch command: the logo, the rows from fetch.ts, and the theme's colours.
// Rows that are still being measured (IPv6, the GPU) fill in where they stand.

import { For } from "solid-js";
import { computeFingerprint, type Session } from "./commands";
import { fetchRows, fetchText, parseAgent, parseFetchArgs, type FetchInput } from "./fetch";
import { findFont } from "./fonts";
import { locale, t, tNow, type Messages } from "./i18n";
import type { ProbeState } from "./probe";
import type { IO } from "./terminal";

/** Eight blocks in the theme's own colours; the built-in theme falls back to AshlarUI's tokens. */
const COLOURS = [
  "var(--t-fg, var(--foreground))",
  "var(--t-red, var(--destructive-text))",
  "var(--t-green, var(--success-text))",
  "var(--t-yellow, var(--warning-text))",
  "var(--t-blue, var(--info-text))",
  "var(--t-magenta, #a855f7)",
  "var(--t-cyan, #06b6d4)",
  "var(--t-muted, var(--muted-foreground))",
];

const address = (s: ProbeState): string | "none" | null =>
  s.status === "ok" ? s.trace.ip : s.status === "fail" ? "none" : null;

export function runFetch(session: Session, args: string[], io: IO) {
  const flags = parseFetchArgs(args);
  if ("error" in flags) return io.print((m) => m.fetch.usage, "dim");

  // A quiet, local computation the inspector runs anyway; fetch wants its GPU and ID.
  if (session.fingerprint().status === "idle") void computeFingerprint(session);

  // Uptime and the command count are what they were when fetch ran, like neofetch's.
  const uptimeSeconds = Math.round(performance.now() / 1000);
  const commands = session.history().length;

  const input = (): FetchInput => {
    const fp = session.fingerprint();
    const b = session.browser();
    const settings = session.fonts.settings();
    const font = settings.font === "custom" ? (settings.custom ?? "custom") : (findFont(settings.font)?.name ?? settings.font);
    return {
      connection: session.connection(),
      v4: address(session.v4()),
      v6: address(session.v6()),
      agent: parseAgent(navigator.userAgent, navigator.maxTouchPoints),
      browserTimezone: b?.timezone ?? null,
      languages: b?.languages ?? [...navigator.languages],
      screen: b?.screen ?? null,
      cores: b?.cores ?? null,
      memoryGb: b?.memoryGb ?? null,
      gpu: fp.status === "ok" ? fp.value.gpu : null,
      browserId: fp.status === "ok" ? fp.value.id : null,
      theme: session.appearance.current().name,
      font: `${font} ${settings.size}px`,
      uptimeSeconds,
      commands,
      warp: [session.v4(), session.v6()].some((s) => s.status === "ok" && (s.trace.warp === "on" || s.trace.warp === "plus")),
      locale: locale(),
      hideIp: flags.hideIp,
    };
  };
  const host = () => session.connection()?.edge.colo?.toLowerCase() ?? "edge";
  const title = () => `visitor@${host()}`;
  const rows = (m: Messages) => fetchRows(input(), m.fetch);

  io.node(() => (
    <div class="term-line my-1 flex flex-col gap-x-[3ch] gap-y-1 sm:flex-row sm:items-start">
      <svg
        class="h-[3.5em] w-auto shrink-0 self-start sm:h-[8em]"
        viewBox="6 13 52 38"
        aria-hidden="true"
      >
        <path
          d="M10 32c6-10 13.5-15 22-15s16 5 22 15c-6 10-13.5 15-22 15s-16-5-22-15Z"
          fill="none"
          stroke="currentColor"
          stroke-width="3.5"
          stroke-linejoin="round"
          class="text-foreground"
        />
        <circle cx="32" cy="32" r="7.5" fill="var(--term-prompt)" />
      </svg>
      <div class="min-w-0">
        <div>
          <span class="tone-prompt font-semibold">visitor</span>
          <span class="tone-dim">@</span>
          <span class="tone-prompt font-semibold">{host()}</span>
        </div>
        <div class="tone-dim" aria-hidden="true">
          {"─".repeat(title().length)}
        </div>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[2ch]">
          <For each={rows(t())}>
            {(row) => (
              <>
                <span class="tone-info font-semibold">{row.label}</span>
                <span class={`wrap-anywhere ${row.tone ? `tone-${row.tone}` : "text-foreground"}`}>{row.value}</span>
              </>
            )}
          </For>
        </div>
        <div class="mt-2 flex gap-0" aria-hidden="true">
          <For each={COLOURS}>{(c) => <span class="inline-block h-[1.2em] w-[3ch]" style={{ background: c }} />}</For>
        </div>
      </div>
    </div>
  ));

  if (flags.copy) {
    const text = fetchText(title(), rows(tNow()));
    navigator.clipboard.writeText(text).then(
      () => io.print((m) => m.fetch.copied, "ok"),
      () => io.print((m) => m.fetch.copyFailed, "warn"),
    );
  }
}
