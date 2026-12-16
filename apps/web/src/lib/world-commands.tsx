// gping and trace: the same line seen from probes around the world. Each
// prints one block that fills in while Globalping's probes report back.

import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import type { Session } from "./commands";
import { printFindings } from "./commands";
import { flag, sparkline } from "./format";
import {
  assessPing,
  assessTrace,
  formatMs,
  GlobalpingError,
  locationsFor,
  parseArgs,
  placeOf,
  runMtr,
  runPing,
  sortByLatency,
  WORLD,
  type Measurement,
  type MtrResult,
  type PingResult,
} from "./globalping";
import { errorText, t, type Messages } from "./i18n";
import { describeError } from "./probe";
import type { IO } from "./terminal";

const Spinner = () => <span class="term-spinner tone-info" />;
const ms = (v: number | null | undefined) => (v == null ? "–" : formatMs(v));

function Head(props: { state: "run" | "ok" | "fail"; children: JSX.Element }) {
  return (
    <div class="flex gap-2 whitespace-pre-wrap">
      <span class="w-3 shrink-0 text-center">
        {props.state === "run" ? <Spinner /> : props.state === "ok" ? <span class="tone-ok">✓</span> : <span class="tone-err">✗</span>}
      </span>
      <span class="min-w-0 break-words">{props.children}</span>
    </div>
  );
}

/** Why a measurement could not start or finish, in words. */
function failure(err: unknown, m: Messages, target: string, from: string[]): string {
  if (err instanceof GlobalpingError) {
    if (err.code === "rate") return m.gping.rateLimited(Math.ceil((err.resetSeconds ?? 3600) / 60));
    if (err.code === "location") return m.gping.noProbesThere(from.join(", ") || "…");
    if (err.code === "target" && /private/i.test(err.message)) return m.gping.privateTarget(target);
    return `${m.gping.refused}: ${err.message}`;
  }
  const code = describeError(err);
  return code === "unreachable" ? m.gping.unreachable : errorText(code, m);
}

/** What to measure, or null after printing why not. */
function target(session: Session, args: string[], io: IO): { target: string; mine: boolean; from: string[] } | null {
  const parsed = parseArgs(args);
  if ("error" in parsed) {
    const input = parsed.input;
    io.print((m) => (parsed.error === "private" ? m.gping.privateTarget(input) : m.gping.invalid(input)), "err");
    return null;
  }
  const own = session.connection()?.ip ?? null;
  const tgt = parsed.target ?? own;
  if (!tgt) {
    io.print((m) => m.gping.noTarget, "warn");
    return null;
  }
  return { target: tgt, mine: !parsed.target || tgt === own, from: parsed.from };
}

// ---------- gping ----------

export async function runGping(session: Session, args: string[], io: IO) {
  const what = target(session, args, io);
  if (!what) return;
  const locations = locationsFor(what.from, WORLD, 6);
  const [m, setM] = createSignal<Measurement<PingResult> | null>(null);
  const [state, setState] = createSignal<"run" | "ok" | "fail">("run");
  const [error, setError] = createSignal<((m: Messages) => string) | null>(null);

  io.node(() => {
    const l = () => t().gping;
    const rows = () => sortByLatency(m()?.results ?? []);
    return (
      <div class="term-line" aria-live="polite">
        <Head state={state()}>
          {l().label} <span class="tone-dim">{l().to(what.target, what.mine)}</span>
          <span class="tone-dim">{m() ? `  ${l().probes(m()!.results.length)}` : ""}</span>
          <Show when={error()}>{(e) => <span class="tone-err">{`  ${e()(t())}`}</span>}</Show>
        </Head>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-[2ch] ps-5">
          <For each={rows()}>
            {(row) => {
              const r = () => row.result;
              return (
                <>
                  <span class="whitespace-pre text-foreground">
                    {flag(row.probe.country)} {placeOf(row.probe)}
                  </span>
                  <span class="tone-dim min-w-0 truncate">
                    AS{row.probe.asn} {row.probe.network}
                  </span>
                  <span class="whitespace-pre text-end">
                    {r().status === "in-progress" ? (
                      <Spinner />
                    ) : r().stats?.avg == null ? (
                      <span class="tone-warn">{l().noReplyShort}</span>
                    ) : (
                      <>
                        <span class="tone-info">{sparkline((r().timings ?? []).map((x) => x.rtt))} </span>
                        <span class={(r().stats!.loss ?? 0) > 0 ? "tone-warn" : "text-foreground"}>{ms(r().stats!.avg)}</span>
                        {(r().stats!.loss ?? 0) > 0 ? <span class="tone-warn">{` ${Math.round(r().stats!.loss!)}%`}</span> : null}
                      </>
                    )}
                  </span>
                </>
              );
            }}
          </For>
        </div>
      </div>
    );
  });

  try {
    const { measurement, remaining } = await runPing(what.target, locations, io.signal, setM);
    setM(measurement);
    setState("ok");
    printFindings(io, (mm) => [
      ...assessPing(measurement.results, mm.gping.verdicts),
      ...(remaining !== null ? [{ tone: "dim" as const, text: mm.gping.remaining(remaining) }] : []),
    ]);
  } catch (err) {
    setState("fail");
    setError(() => (mm: Messages) => failure(err, mm, what.target, what.from));
  }
}

// ---------- trace ----------

export async function runTrace(session: Session, args: string[], io: IO) {
  const what = target(session, args, io);
  if (!what) return;
  const locations = locationsFor(what.from.slice(0, 1), [{ magic: "world", limit: 1 }], 1);
  const [m, setM] = createSignal<Measurement<MtrResult> | null>(null);
  const [state, setState] = createSignal<"run" | "ok" | "fail">("run");
  const [error, setError] = createSignal<((m: Messages) => string) | null>(null);

  io.node(() => {
    const l = () => t().trace;
    const probe = () => m()?.results[0]?.probe;
    const hops = () => m()?.results[0]?.result.hops ?? [];
    return (
      <div class="term-line" aria-live="polite">
        <Head state={state()}>
          {l().label} <span class="tone-dim">{t().gping.to(what.target, what.mine)}</span>
          <Show when={probe()}>
            {(p) => (
              <span class="tone-dim">
                {"  "}
                {l().from(`${flag(p().country)} ${placeOf(p())}`, `AS${p().asn} ${p().network}`)}
              </span>
            )}
          </Show>
          <Show when={error()}>{(e) => <span class="tone-err">{`  ${e()(t())}`}</span>}</Show>
        </Head>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-[2ch] ps-5">
          <For each={hops()}>
            {(hop, i) => (
              <>
                <span class="tone-dim text-end">{i() + 1}</span>
                <span class="min-w-0 wrap-anywhere">
                  {hop.resolvedAddress ? (
                    <>
                      <span class="text-foreground">{hop.resolvedHostname && hop.resolvedHostname !== hop.resolvedAddress ? hop.resolvedHostname : hop.resolvedAddress}</span>
                      <span class="tone-dim">{hop.asn.length ? `  AS${hop.asn.join(",")}` : ""}</span>
                    </>
                  ) : (
                    <span class="tone-dim">{l().silent}</span>
                  )}
                </span>
                <span class="whitespace-pre text-end">
                  {hop.stats.avg == null ? (
                    <span class="tone-dim">–</span>
                  ) : (
                    <>
                      {(hop.stats.loss ?? 0) > 0 ? <span class="tone-warn">{`${Math.round(hop.stats.loss!)}%  `}</span> : null}
                      {ms(hop.stats.avg)}
                    </>
                  )}
                </span>
              </>
            )}
          </For>
          <Show when={state() === "run"}>
            <span />
            <span>
              <Spinner />
            </span>
            <span />
          </Show>
        </div>
      </div>
    );
  });

  try {
    const { measurement, remaining } = await runMtr(what.target, locations, io.signal, setM);
    setM(measurement);
    const result = measurement.results[0]?.result;
    setState(result?.status === "finished" ? "ok" : "fail");
    if (!result) return;
    printFindings(io, (mm) => [
      ...assessTrace(result, what.target, mm.trace.verdicts),
      ...(remaining !== null ? [{ tone: "dim" as const, text: mm.gping.remaining(remaining) }] : []),
    ]);
  } catch (err) {
    setState("fail");
    setError(() => (mm: Messages) => failure(err, mm, what.target, what.from));
  }
}
