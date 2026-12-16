import { cn } from "@ashlar-ui/ui/lib/utils";
import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import { t } from "../lib/i18n";
import { PromptText, type Block, type PromptParts, type Terminal } from "../lib/terminal";

/** One Warp-style command block: prompt + command header with copy/rerun actions, and its output. */
function CommandBlock(props: { block: Block; terminal: Terminal }) {
  let bodyEl: HTMLDivElement | undefined;
  const [copied, setCopied] = createSignal(false);

  const copyOutput = (e: MouseEvent) => {
    e.stopPropagation();
    const text = bodyEl?.innerText?.trim() || props.block.command || "";
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  const rerun = (e: MouseEvent) => {
    e.stopPropagation();
    if (!props.block.command || props.terminal.busy()) return;
    void props.terminal.run(props.block.command);
  };

  return (
    <Show
      when={props.block.prompt !== null}
      fallback={
        <div class="mb-2">
          <For each={props.block.lines}>{(line) => line.view()}</For>
        </div>
      }
    >
      <section
        tabindex={0}
        class="group relative my-1 -mx-2 rounded-lg border border-transparent bg-transparent px-2 py-1.5 outline-none transition-colors duration-instant hover:border-border-subtle hover:bg-secondary/20 active:border-border active:bg-secondary/25 focus-within:border-border-subtle focus-within:bg-secondary/20"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="term-line min-w-0 whitespace-pre-wrap break-words">
            <PromptText {...props.block.prompt!} /> <span class="font-medium text-foreground">{props.block.command}</span>
            {props.block.suffix ? <span class="tone-dim">{props.block.suffix}</span> : null}
          </div>
          <Show when={props.block.command && !props.block.suffix}>
            <div class="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-instant group-hover:opacity-100 group-active:opacity-100 group-focus-within:opacity-100">
              <Show when={props.block.lines.length > 0}>
                <button
                  type="button"
                  onClick={copyOutput}
                  aria-label="Copy output"
                  title="Copy"
                  class="rounded-sm px-1.5 py-0.5 text-[0.8em] text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground"
                >
                  {copied() ? "✓" : "⎘"}
                </button>
              </Show>
              <button
                type="button"
                disabled={props.terminal.busy()}
                onClick={rerun}
                aria-label="Run again"
                title="Rerun"
                class="rounded-sm px-1.5 py-0.5 text-[0.8em] text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground disabled:opacity-40"
              >
                ↻
              </button>
            </div>
          </Show>
        </div>
        <Show when={props.block.lines.length > 0}>
          <div ref={bodyEl} class="mt-1">
            <For each={props.block.lines}>{(line) => line.view()}</For>
          </div>
        </Show>
      </section>
    </Show>
  );
}

/** The scrollback and the input line. Clicking anywhere that isn't a text selection focuses the input. */
export function TerminalPane(props: { terminal: Terminal; prompt: PromptParts; ref?: (input: HTMLInputElement) => void; class?: string }) {
  let scroller!: HTMLDivElement;
  let input!: HTMLInputElement;

  // Follow the output: new lines, tasks settling, and inline suggestion hints keep the prompt in view.
  createEffect(
    () => [props.terminal.lines().length, props.terminal.busy(), props.terminal.draft()] as const,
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
      case "ArrowRight": {
        const s = t.suggest();
        if (s?.completion && input.selectionStart === t.draft().length && input.selectionEnd === t.draft().length) {
          e.preventDefault();
          t.setDraft(s.completion);
        }
        break;
      }
      case "Tab": {
        e.preventDefault();
        const s = t.suggest();
        if (s?.completion && s.completion.includes(" ") && s.completion.toLowerCase().startsWith(t.draft().toLowerCase())) {
          t.setDraft(s.completion);
        } else {
          t.complete();
        }
        break;
      }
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
        <For each={props.terminal.blocks()}>{(block) => <CommandBlock block={block} terminal={props.terminal} />}</For>

        <div class="mt-1">
          <label class="flex items-center gap-2 whitespace-pre">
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
          <div class={cn("relative min-w-0 flex-1", props.terminal.busy() && "w-0 flex-none")}>
            <Show when={!props.terminal.busy() && props.terminal.suggest()}>
              {(s) => (
                <div
                  aria-hidden="true"
                  class="term-ghost pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre select-none"
                >
                  <span class="invisible">{props.terminal.draft()}</span>
                  <span class="tone-dim opacity-55">{s().suffix}</span>
                </div>
              )}
            </Show>
            <input
              ref={(el) => {
                input = el;
                props.ref?.(el);
              }}
              class={cn("term-input relative w-full bg-transparent p-0 text-foreground outline-none", props.terminal.busy() && "w-0 opacity-0")}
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
          </div>
        </label>

        <Show when={!props.terminal.busy() && props.terminal.suggest()}>
          {(s) => (
            <Show when={s().summary || s().completion}>
              <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.9em] leading-snug">
                <Show when={s().completion}>
                  {(c) => (
                    <button
                      type="button"
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        props.terminal.setDraft(c());
                        input.focus({ preventScroll: true });
                      }}
                      class="rounded-sm bg-secondary/80 px-1.5 py-0.5 text-[0.85em] text-muted-foreground transition-colors duration-instant hover:text-foreground"
                    >
                      → {c()}
                    </button>
                  )}
                </Show>
                <Show when={s().signature}>
                  {(sig) => <span class="tone-info opacity-85">{sig()}</span>}
                </Show>
                <Show when={s().summary}>
                  {(sum) => <span class="tone-dim">{sum()}</span>}
                </Show>
              </div>
            </Show>
          )}
        </Show>
        </div>
      </div>
    </div>
  );
}
