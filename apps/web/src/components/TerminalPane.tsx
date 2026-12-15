import { cn } from "@ashlar-ui/ui/lib/utils";
import { createEffect, For, Show } from "solid-js";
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
      <div ref={scroller} class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 sm:px-5" role="log" aria-label="Terminal output">
        <For each={props.terminal.lines()}>{(line) => line.view()}</For>

        <label class="mt-1 flex items-center gap-2 whitespace-pre">
          <Show when={!props.terminal.busy()} fallback={<span class="tone-dim">running… press Ctrl+C to cancel</span>}>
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
            readonly={props.terminal.busy()}
            aria-label="Command"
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
