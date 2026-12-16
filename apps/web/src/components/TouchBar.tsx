import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
} from "@ashlar-ui/ui/components/bottom-sheet";
import { cn } from "@ashlar-ui/ui/lib/utils";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { t, type Messages } from "../lib/i18n";
import type { Terminal } from "../lib/terminal";

type SubItem = { label: string; input: string; run: boolean };
type QuickItem = { name: keyof Messages["cmd"]; input: string; run: boolean; subs?: SubItem[] };

/** Commands shown in the mobile bottom sheet. Items with `run: false` type into the input and open the keyboard. */
const QUICK: QuickItem[] = [
  { name: "whoami", input: "whoami", run: true },
  {
    name: "fetch",
    input: "fetch",
    run: true,
    subs: [
      { label: "--no-ip", input: "fetch --no-ip", run: true },
      { label: "--copy", input: "fetch --copy", run: true },
    ],
  },
  { name: "probe", input: "probe", run: true },
  { name: "privacy", input: "privacy", run: true },
  {
    name: "hackme",
    input: "hackme",
    run: true,
    subs: [
      { label: "--no-ip", input: "hackme --no-ip", run: true },
      { label: "ports", input: "hackme ports", run: true },
      { label: "ports <ip>", input: "hackme ports ", run: false },
    ],
  },
  { name: "dns", input: "dns", run: true },
  { name: "fingerprint", input: "fingerprint", run: true },
  {
    name: "wifi",
    input: "wifi",
    run: true,
    subs: [
      { label: "speed", input: "wifi speed", run: true },
      { label: "bloat", input: "wifi bloat", run: true },
      { label: "monitor", input: "wifi monitor", run: true },
      { label: "qr <ssid>", input: "wifi qr ", run: false },
      { label: "pass", input: "wifi pass", run: true },
      { label: "captive", input: "wifi captive", run: true },
    ],
  },
  {
    name: "speed",
    input: "speed",
    run: true,
    subs: [{ label: "quick", input: "speed quick", run: true }],
  },
  { name: "reach", input: "reach", run: true },
  { name: "ping", input: "ping", run: true },
  {
    name: "gping",
    input: "gping",
    run: true,
    subs: [{ label: "host / from", input: "gping ", run: false }],
  },
  {
    name: "trace",
    input: "trace",
    run: true,
    subs: [{ label: "host / from", input: "trace ", run: false }],
  },
  { name: "check", input: "check ", run: false },
  { name: "whois", input: "whois ", run: false },
  { name: "tls", input: "tls", run: true },
  { name: "headers", input: "headers", run: true },
  {
    name: "share",
    input: "share",
    run: true,
    subs: [
      { label: "1d", input: "share 1d", run: true },
      { label: "7d", input: "share 7d", run: true },
      { label: "30d", input: "share 30d", run: true },
    ],
  },
  {
    name: "theme",
    input: "theme",
    run: true,
    subs: [
      { label: "pick", input: "theme pick", run: true },
      { label: "light", input: "theme light", run: true },
      { label: "dark", input: "theme dark", run: true },
    ],
  },
  {
    name: "font",
    input: "font",
    run: true,
    subs: [
      { label: "pick", input: "font pick", run: true },
      { label: "reset", input: "font reset", run: true },
    ],
  },
  { name: "help", input: "help", run: true },
];

/**
 * The keys a phone keyboard lacks (Tab, ↑, ↓, ^C, clear) plus a button that
 * opens the command list (with subcommands) in a bottom sheet. Pressing keys
 * never takes focus from the input, so the keyboard stays up.
 */
export function TouchBar(props: { terminal: Terminal; focusInput: (force?: boolean) => void; class?: string }) {
  const term = props.terminal;
  const [sheetOpen, setSheetOpen] = createSignal(false);
  // Keep focus (and the on-screen keyboard) on the input.
  const hold = (e: PointerEvent) => e.preventDefault();

  const trigger = (input: string, run: boolean) => {
    setSheetOpen(false);
    if (run) void term.run(input.trim());
    else term.setDraft(input);
    // A command that needs an argument needs the keyboard.
    props.focusInput(!run);
  };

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

      <BottomSheet open={sheetOpen()} onOpenChange={setSheetOpen} snapPoints={[0.65, 0.92]}>
        <BottomSheetContent>
          <BottomSheetHeader class="pb-2">
            <BottomSheetTitle>{t().mobile.quick}</BottomSheetTitle>
          </BottomSheetHeader>
          <BottomSheetBody class="px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div class="flex flex-col divide-y divide-border-subtle" role="list">
              <For each={QUICK}>
                {(q) => (
                  <div role="listitem" class="py-2">
                    <button
                      type="button"
                      disabled={term.busy()}
                      onClick={() => trigger(q.input, q.run)}
                      class="flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1 text-start transition-colors duration-instant active:bg-fill-active disabled:opacity-40"
                    >
                      <span class="term text-ui-sm font-semibold text-foreground">{q.input.trim()}</span>
                      <span class="text-ui-xs text-muted-foreground">{t().cmd[q.name]}</span>
                    </button>
                    <Show when={q.subs?.length}>
                      <div class="mt-1.5 flex flex-wrap gap-1.5 px-2">
                        <For each={q.subs}>
                          {(sub) => (
                            <button
                              type="button"
                              disabled={term.busy()}
                              onClick={() => trigger(sub.input, sub.run)}
                              class="term rounded-full border border-border bg-secondary/50 px-2.5 py-1 text-ui-xs text-foreground transition-colors duration-instant active:bg-fill-active disabled:opacity-40"
                            >
                              {sub.label}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </BottomSheetBody>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
