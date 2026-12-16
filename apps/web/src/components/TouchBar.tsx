import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
} from "@ashlar-ui/ui/components/bottom-sheet";
import { cn } from "@ashlar-ui/ui/lib/utils";
import type { JSX } from "@solidjs/web";
import { createSignal, For } from "solid-js";
import { t, type Messages } from "../lib/i18n";
import type { Terminal } from "../lib/terminal";

type QuickItem = { name: keyof Messages["cmd"]; input: string; run: boolean };

/** Commands shown in the mobile bottom sheet. Commands that need an argument are typed, not run. */
const QUICK: QuickItem[] = [
  { name: "whoami", input: "whoami", run: true },
  { name: "fetch", input: "fetch", run: true },
  { name: "probe", input: "probe", run: true },
  { name: "privacy", input: "privacy", run: true },
  { name: "hackme", input: "hackme", run: true },
  { name: "dns", input: "dns", run: true },
  { name: "fingerprint", input: "fingerprint", run: true },
  { name: "wifi", input: "wifi", run: true },
  { name: "speed", input: "speed", run: true },
  { name: "reach", input: "reach", run: true },
  { name: "ping", input: "ping", run: true },
  { name: "gping", input: "gping", run: true },
  { name: "trace", input: "trace", run: true },
  { name: "check", input: "check ", run: false },
  { name: "whois", input: "whois ", run: false },
  { name: "tls", input: "tls", run: true },
  { name: "headers", input: "headers", run: true },
  { name: "help", input: "help", run: true },
];

/**
 * The keys a phone keyboard lacks (Tab, ↑, ↓, ^C, clear) plus a button that
 * opens the command list in a bottom sheet. Pressing keys never takes focus
 * from the input, so the keyboard stays up. Shown on touch screens and narrow windows.
 */
export function TouchBar(props: { terminal: Terminal; focusInput: (force?: boolean) => void; class?: string }) {
  const term = props.terminal;
  const [sheetOpen, setSheetOpen] = createSignal(false);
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
        "flex h-9 min-w-9 shrink-0 items-center justify-center rounded-md bg-secondary px-2 text-ui-sm text-foreground transition-colors duration-instant active:bg-fill-strong disabled:opacity-40",
        p.class,
      )}
    >
      {p.children}
    </button>
  );

  return (
    <>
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
        <button
          type="button"
          onPointerDown={hold}
          onClick={() => setSheetOpen(true)}
          aria-label={t().mobile.quick}
          title={t().mobile.quick}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen() ? "true" : "false"}
          class="ms-auto flex h-9 min-w-0 shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-2.5 text-ui-sm text-foreground transition-colors duration-instant active:bg-fill-active"
        >
          <span aria-hidden="true">⌘</span>
          <span class="truncate">{t().mobile.cmds}</span>
        </button>
      </div>

      <BottomSheet open={sheetOpen()} onOpenChange={setSheetOpen} snapPoints={[0.6, 0.9]}>
        <BottomSheetContent>
          <BottomSheetHeader class="pb-2">
            <BottomSheetTitle>{t().mobile.quick}</BottomSheetTitle>
          </BottomSheetHeader>
          <BottomSheetBody class="px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div class="flex flex-col divide-y divide-border-subtle" role="list">
              <For each={QUICK}>
                {(q) => (
                  <button
                    type="button"
                    role="listitem"
                    disabled={term.busy()}
                    onClick={() => {
                      setSheetOpen(false);
                      if (q.run) void term.run(q.input.trim());
                      else term.setDraft(q.input);
                      // A command that needs an argument needs the keyboard.
                      props.focusInput(!q.run);
                    }}
                    class="flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2.5 text-start transition-colors duration-instant active:bg-fill-active disabled:opacity-40"
                  >
                    <span class="term text-ui-sm font-semibold text-foreground">{q.input.trim()}</span>
                    <span class="text-ui-xs text-muted-foreground">{t().cmd[q.name]}</span>
                  </button>
                )}
              </For>
            </div>
          </BottomSheetBody>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
