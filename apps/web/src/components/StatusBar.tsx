import { cn } from "@ashlar-ui/ui/lib/utils";
import type { Connection } from "@clairvoyance/core";
import { createSignal, onSettled } from "solid-js";
import type { ProbeState } from "../lib/probe";

function Dot(props: { state: ProbeState; label: string }) {
  const tone = () =>
    props.state.status === "ok"
      ? "bg-success"
      : props.state.status === "fail"
        ? "bg-foreground/25"
        : props.state.status === "running"
          ? "animate-pulse bg-info"
          : "bg-foreground/15";
  const text = () =>
    props.state.status === "ok" ? "up" : props.state.status === "fail" ? "down" : props.state.status === "running" ? "probing" : "unknown";
  return (
    <span class="inline-flex items-center gap-1.5" title={`${props.label}: ${text()}`}>
      <span class={cn("size-1.5 rounded-full", tone())} aria-hidden="true" />
      <span>{props.label}</span>
      <span class="sr-only">{text()}</span>
    </span>
  );
}

/** A tmux-style line along the bottom of the window. */
export function StatusBar(props: {
  connection: Connection | null;
  v4: ProbeState;
  v6: ProbeState;
  busy: boolean;
  themeName: string;
  onThemeClick: () => void;
}) {
  // The clock only exists in the browser, so the server render and hydration agree.
  const [now, setNow] = createSignal<string | null>(null);
  onSettled(() => {
    const tick = () => setNow(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  });
  const edge = () => props.connection?.edge;
  return (
    <div class="term flex h-7 shrink-0 items-center gap-3 overflow-hidden border-t border-border-subtle bg-secondary/60 px-3 text-ui-2xs whitespace-nowrap text-muted-foreground" role="status">
      <span class="rounded-sm bg-success px-1.5 font-semibold text-success-foreground">clairvoyance</span>
      <span class="text-foreground">0:session{props.busy ? "+" : "*"}</span>
      <span class="hidden h-3 w-px bg-border sm:block" aria-hidden="true" />
      <Dot state={props.v4} label="v4" />
      <Dot state={props.v6} label="v6" />
      <span class="ms-auto hidden items-center gap-3 sm:flex">
        {edge()?.colo ? <span>edge {edge()!.colo}</span> : null}
        {edge()?.httpProtocol ? <span>{edge()!.httpProtocol}</span> : null}
        {edge()?.tcpRtt != null ? <span>rtt {edge()!.tcpRtt}ms</span> : null}
      </span>
      <button
        type="button"
        onClick={() => props.onThemeClick()}
        class="ms-auto rounded-sm px-1 transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border sm:ms-0"
        aria-label={`Color theme: ${props.themeName}. Change`}
      >
        {props.themeName}
      </button>
      <span class="tabular-nums">{now() ?? "--:--:--"}</span>
    </div>
  );
}
