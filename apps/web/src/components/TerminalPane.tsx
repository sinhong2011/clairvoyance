import { cn } from "@ashlar-ui/ui/lib/utils";
import { createEffect, For, onSettled, Show } from "solid-js";
import { t } from "../lib/i18n";
import { PromptText, type PromptParts, type Terminal } from "../lib/terminal";

/** The scrollback and the input line. Clicking anywhere that isn't a text selection focuses the input. */
export function TerminalPane(props: { terminal: Terminal; prompt: PromptParts; ref?: (input: HTMLInputElement) => void; class?: string }) {
  let scroller!: HTMLDivElement;
  let input!: HTMLInputElement;

  // Follow the output: new lines and tasks settling both grow the scrollback.
  createEffect(
    () => [props.terminal.lines().length, props.terminal.busy()] as const,
    () => {
      scroller.scrollTop = scroller.scrollHeight;
    },
  );

  // Stay on the input line when the pane changes size, e.g. when the on-screen keyboard opens,
  // unless the reader has scrolled up to read older output.
  let pinned = true;
  const toBottom = () => {
    scroller.scrollTop = scroller.scrollHeight;
  };
  onSettled(() => {
    const onScroll = () => {
      pinned = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 32;
    };
    const resized = new ResizeObserver(() => {
      if (pinned) toBottom();
    });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    resized.observe(scroller);
    return () => {
      resized.disconnect();
      scroller.removeEventListener("scroll", onScroll);
    };
  });

  const onKeyDown = (e: KeyboardEvent) => {
    const t = props.terminal;
    if (e.ctrlKey && e.key.toLowerCase() === "c") {
      // Leave a real copy alone.
      if (window.getSelection()?.toString()) return;
      e.preventDefault();
      t.interrupt();
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      t.clear();
      return;
    }
    if (t.busy()) {
      // A command waiting for the user (the tour): Enter goes on, Esc stops.
      if (t.waiting() && (e.key === "Enter" || e.key === "Escape")) {
        e.preventDefault();
        t.press(e.key === "Enter" ? "next" : "quit");
        return;
      }
      if (e.key.length === 1 || e.key === "Enter") e.preventDefault();
      return;
    }
    switch (e.key) {
      case "Enter": {
        e.preventDefault();
        const value = t.draft();
        t.setDraft("");
        void t.run(value);
        break;
      }
      case "ArrowUp":
        e.preventDefault();
        t.historyStep(-1);
        break;
      case "ArrowDown":
        e.preventDefault();
        t.historyStep(1);
        break;
      case "Tab":
        e.preventDefault();
        t.complete();
        break;
      case "Escape":
        if (t.draft()) {
          e.preventDefault();
          t.setDraft("");
        }
        break;
    }
  };

  return (
    <div
      class={cn("term flex min-h-0 flex-col", props.class)}
      onClick={() => {
        if (!window.getSelection()?.toString()) input.focus({ preventScroll: true });
      }}
    >
      <div ref={scroller} class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 sm:px-5" role="log" aria-label={t().term.output}>
        <For each={props.terminal.lines()}>{(line) => line.view()}</For>

        <label class="mt-1 flex items-center gap-2 whitespace-pre">
          <Show
            when={!props.terminal.busy()}
            fallback={
              <Show when={props.terminal.waiting()} fallback={<span class="tone-dim">{t().term.running}</span>}>
                <span class="flex flex-wrap items-center gap-2 whitespace-normal">
                  <button
                    type="button"
                    onClick={() => props.terminal.press("next")}
                    class="rounded-sm bg-secondary px-1.5 text-foreground transition-colors duration-instant hover:bg-fill-hover focus-key:focus-border"
                  >
                    {t().term.next}
                  </button>
                  <button
                    type="button"
                    onClick={() => props.terminal.press("quit")}
                    class="rounded-sm px-1.5 text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border"
                  >
                    {t().term.stop}
                  </button>
                  <span class="tone-dim">{t().term.waitHint}</span>
                </span>
              </Show>
            }
          >
            <PromptText {...props.prompt} />
          </Show>
          <input
            ref={(el) => {
              input = el;
              props.ref?.(el);
            }}
            class={cn("term-input min-w-0 flex-1 bg-transparent p-0 text-foreground outline-none", props.terminal.busy() && "w-0 flex-none opacity-0")}
            value={props.terminal.draft()}
            onInput={(e) => props.terminal.setDraft(e.currentTarget.value)}
            onKeyDown={onKeyDown}
            onFocus={toBottom}
            readonly={props.terminal.busy()}
            aria-label={t().term.input}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            enterkeyhint="go"
          />
        </label>
      </div>
    </div>
  );
}
