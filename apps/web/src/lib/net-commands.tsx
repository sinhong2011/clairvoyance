// Commands that measure the line itself: a speed test against Cloudflare, and
// whether well-known sites are reachable from this browser. Both print one
// block that fills in while they run, then what the numbers mean.

import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { printFindings } from "./commands";
import { formatBps, formatBytes, sparkline } from "./format";
import { errorText, t } from "./i18n";
import { describeError } from "./probe";
import { assessReach, GROUPS, hostOf, reachOnce, SITES, SLOW_MS, type ReachOutcome } from "./reach";
import {
  assessSpeed,
  FULL,
  percentile,
  QUICK,
  runSpeedTest,
  SPEED_HOST,
  summarizeSpeed,
  throughput,
  type SpeedPhase,
  type SpeedResult,
  type Transfer,
} from "./speed";
import type { IO } from "./terminal";

export const Spinner = () => <span class="term-spinner tone-info" />;

/** The ✓/✗/spinner column of a block's first line. */
export function Status(props: { state: "run" | "ok" | "fail" }) {
  return (
    <span class="w-3 shrink-0 text-center">
      {props.state === "run" ? <Spinner /> : props.state === "ok" ? <span class="tone-ok">✓</span> : <span class="tone-err">✗</span>}
    </span>
  );
}

const ms = (v: number | null) => (v === null ? "…" : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`);

// ---------- speed ----------

export async function runSpeed(args: string[], io: IO) {
  const mode = (args[0] ?? "").toLowerCase();
  if (mode && mode !== "quick") return io.print((m) => m.speed.usage, "dim");
  const plan = mode === "quick" ? QUICK : FULL;

  const [phase, setPhase] = createSignal<SpeedPhase | "fail">("latency");
  const [colo, setColo] = createSignal<string | null>(null);
  const [latency, setLatency] = createSignal<number[]>([]);
  const [loaded, setLoaded] = createSignal<number[]>([]);
  const [down, setDown] = createSignal<Transfer[]>([]);
  const [up, setUp] = createSignal<Transfer[]>([]);
  const [live, setLive] = createSignal<number | null>(null);
  const [bytes, setBytes] = createSignal(0);
  const [error, setError] = createSignal<string | null>(null);
  // Plain copies: Solid applies signal writes on the next flush, so never read back what was just written.
  const acc = { latency: [] as number[], loaded: [] as number[], down: [] as Transfer[], up: [] as Transfer[], bytes: 0 };

  io.node(() => {
    const l = () => t().speed;
    const state = () => (phase() === "done" ? "ok" : phase() === "fail" ? "fail" : "run");
    const active = (p: SpeedPhase) => phase() === p;
    const pending = (p: SpeedPhase) => {
      const order: Array<SpeedPhase | "fail"> = ["latency", "download", "upload", "done"];
      return order.indexOf(phase()) < order.indexOf(p) && phase() !== "fail";
    };
    const rate = (list: Transfer[], p: SpeedPhase): JSX.Element => {
      if (pending(p)) return <span class="tone-dim">…</span>;
      const final = throughput(list);
      const shown = active(p) ? (live() ?? final) : final;
      return (
        <>
          {active(p) ? (
            <>
              <Spinner />{" "}
            </>
          ) : null}
          <span class="font-semibold text-foreground">{shown === null ? "…" : formatBps(shown)}</span>
          <span class="tone-info">
            {"  "}
            {sparkline(list.map((x) => x.bps))}
          </span>
        </>
      );
    };
    const rows = (): Array<[string, JSX.Element]> => {
      const lat = percentile(latency(), 0.5);
      const load = percentile(loaded(), 0.5);
      const j = summarizeSpeed({ latency: latency(), loaded: [], download: [], upload: [] }).jitter;
      return [
        [
          l().latency,
          <>
            {active("latency") ? (
              <>
                <Spinner />{" "}
              </>
            ) : null}
            <span class="font-semibold text-foreground">{ms(lat)}</span>
            {j !== null ? <span class="tone-dim">{`  ${l().jitter} ${ms(j)}`}</span> : null}
            <span class="tone-info">
              {"  "}
              {sparkline(latency())}
            </span>
          </>,
        ],
        [l().download, rate(down(), "download")],
        [l().upload, rate(up(), "upload")],
        [
          l().loaded,
          pending("download") || load === null ? (
            <span class="tone-dim">…</span>
          ) : (
            <span class={lat !== null && load - lat >= 100 ? "tone-warn" : undefined}>
              {ms(load)}
              {lat !== null && load - lat >= 1 ? <span class="tone-dim">{`  (+${ms(load - lat)})`}</span> : null}
            </span>
          ),
        ],
        [l().data, <span class="tone-dim">{formatBytes(bytes())}</span>],
      ];
    };
    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={state()} />
          <span class="min-w-0 break-words">
            {l().label}{" "}
            <span class="tone-dim">
              {l().via(SPEED_HOST, colo())}
              {mode === "quick" ? ` · ${l().quick}` : ""}
            </span>
            <Show when={error()}>{(e) => <span class="tone-err">{`  ${e()}`}</span>}</Show>
          </span>
        </div>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch] ps-5">
          <For each={rows()}>
            {(row) => (
              <>
                <span class="tone-dim whitespace-pre">{row[0]}</span>
                <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{row[1]}</span>
              </>
            )}
          </For>
        </div>
      </div>
    );
  });

  let result: SpeedResult;
  try {
    result = await runSpeedTest(plan, io.signal, {
      phase: (p) => {
        setLive(null);
        setPhase(p);
      },
      colo: setColo,
      latency: (v) => setLatency((acc.latency = [...acc.latency, v])),
      loaded: (v) => setLoaded((acc.loaded = [...acc.loaded, v])),
      live: (_dir, bps) => setLive(bps),
      transfer: (dir, x) => {
        setLive(null);
        if (dir === "download") setDown((acc.down = [...acc.down, x]));
        else setUp((acc.up = [...acc.up, x]));
        setBytes((acc.bytes += x.bytes));
      },
    });
  } catch (err) {
    const code = describeError(err);
    setPhase("fail");
    setError(code === "cancelled" ? t().errors.cancelled : code === "unreachable" ? t().speed.unreachable : errorText(code, t()));
    return;
  }
  const summary = summarizeSpeed(result);
  printFindings(io, (m) => assessSpeed(summary, m.speed.verdicts));
}

// ---------- reach ----------

export async function runReach(io: IO) {
  const [outcomes, setOutcomes] = createSignal<Record<string, ReachOutcome>>({});
  const acc: Record<string, ReachOutcome> = {};
  const [state, setState] = createSignal<"run" | "ok" | "fail">("run");

  io.node(() => {
    const l = () => t().reach;
    const done = () => Object.keys(outcomes()).length;
    const cell = (name: string): JSX.Element => {
      const o = outcomes()[name];
      if (!o) return state() === "fail" ? <span class="tone-dim">–</span> : <Spinner />;
      if (o.ok) return <span class={o.ms >= SLOW_MS ? "tone-warn" : "tone-ok"}>{`✓ ${o.ms} ms`}</span>;
      return <span class="tone-err">{`✗ ${o.error === "timed out" ? l().timedOut : o.error === "cancelled" ? t().errors.cancelled : l().blocked}`}</span>;
    };
    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={state()} />
          <span class="min-w-0 break-words">
            {l().label} <span class="tone-dim">{l().sites(done(), SITES.length)}</span>
          </span>
        </div>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-[2ch] ps-5">
          <For each={GROUPS}>
            {(group) => (
              <>
                <span class="tone-info col-span-3 mt-[0.4em] first:mt-0">{l().groups[group]}</span>
                <For each={SITES.filter((s) => s.group === group)}>
                  {(site) => (
                    <>
                      <span class="whitespace-pre text-foreground">{site.name}</span>
                      <span class="tone-dim min-w-0 truncate">{hostOf(site)}</span>
                      <span class="whitespace-pre text-end">{cell(site.name)}</span>
                    </>
                  )}
                </For>
              </>
            )}
          </For>
        </div>
      </div>
    );
  });

  const results = await Promise.all(
    SITES.map(async (site) => {
      const outcome = await reachOnce(site, io.signal);
      acc[site.name] = outcome;
      setOutcomes({ ...acc });
      return { site, outcome };
    }),
  );
  if (io.signal.aborted) return setState("fail");
  setState("ok");
  printFindings(io, (m) => assessReach(results, m.reach.verdicts));
}
