import { cn } from "@ashlar-ui/ui/lib/utils";
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { t } from "../lib/i18n";
import type { Terminal } from "../lib/terminal";

/** Commands a thumb reaches for most. `check` takes an argument, so it is typed, not run. */
const QUICK: Array<{ input: string; run: boolean }> = [
  { input: "whoami", run: true },
  { input: "fetch", run: true },
  { input: "probe", run: true },
  { input: "privacy", run: true },
  { input: "dns", run: true },
  { input: "fingerprint", run: true },
  { input: "check ", run: false },
  { input: "wifi", run: true },
  { input: "speed", run: true },
  { input: "reach", run: true },
  { input: "ping", run: true },
  { input: "gping", run: true },
  { input: "trace", run: true },
  { input: "tls", run: true },
  { input: "help", run: true },
];

/**
 * The keys a phone keyboard lacks (Tab, ↑, ↓, ^C) and a row of quick commands,
 * above the on-screen keyboard. Pressing them never takes focus from the input,
 * so the keyboard stays up. Shown on touch screens and narrow windows.
 */
export function TouchBar(props: { terminal: Terminal; focusInput: (force?: boolean) => void; class?: string }) {
  const term = props.terminal;
  // Keep focus (and the on-screen keyboard) on the input.
  const hold = (e: PointerEvent) => e.preventDefault();

  const Key = (p: { label: string; onPress: () => void; children: JSX.Element; class?: string }) => (
    <button
      type="button"
      onPointerDown={hold}
      onClick={() => {
        p.onPress();
        props.focusInput();
      }}
      aria-label={p.label}
      title={p.label}
      class={cn(
        "flex h-9 min-w-10 shrink-0 items-center justify-center rounded-md bg-secondary px-2.5 text-ui-sm text-foreground transition-colors duration-instant active:bg-fill-strong disabled:opacity-40",
        p.class,
      )}
    >
      {p.children}
    </button>
  );

  return (
    <div
      class={cn("term flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-border-subtle bg-background px-2 py-1.5 scrollbar-none", props.class)}
      role="toolbar"
      aria-label={t().mobile.keys}
    >
      <Key label={t().mobile.tab} onPress={() => term.complete()}>
        ⇥
      </Key>
      <Key label={t().mobile.up} onPress={() => term.historyStep(-1)}>
        ↑
      </Key>
      <Key label={t().mobile.down} onPress={() => term.historyStep(1)}>
        ↓
      </Key>
      <Key label={t().mobile.cancel} onPress={() => term.interrupt()} class="text-destructive-text">
        ^C
      </Key>
      <Key label={t().mobile.clear} onPress={() => term.clear()}>
        clear
      </Key>
      <span class="mx-0.5 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
      <div class="flex shrink-0 items-center gap-1.5" role="group" aria-label={t().mobile.quick}>
        <For each={QUICK}>
          {(q) => (
            <button
              type="button"
              onPointerDown={hold}
              disabled={term.busy()}
              onClick={() => {
                if (q.run) void term.run(q.input.trim());
                else term.setDraft(q.input);
                // A command that needs an argument needs the keyboard.
                props.focusInput(!q.run);
              }}
              class="h-9 shrink-0 rounded-full border border-border px-3 text-ui-sm text-muted-foreground transition-colors duration-instant active:bg-fill-active disabled:opacity-40"
            >
              {q.input.trim()}
            </button>
          )}
        </For>
      </div>
    </div>
  );
}
