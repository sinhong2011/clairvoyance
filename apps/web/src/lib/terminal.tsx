// The terminal engine: an append-only list of printed lines, a command table,
// history and completion. Lines are views (functions returning JSX), so a
// command can print a plain string, an aligned table, or a task whose status
// updates in place while it runs.
//
// Solid 2 applies signal writes on the next flush, so the engine keeps its
// own state in plain variables and only pushes snapshots into signals for
// rendering: it never reads a signal it has just written.

import type { JSX } from "@solidjs/web";
import { createSignal, For, untrack } from "solid-js";
import { t, type Messages } from "./i18n";
import { rich } from "./i18n/rich";

export type Tone = "ok" | "warn" | "err" | "info" | "dim" | "prompt";

export type Line = { id: number; view: () => JSX.Element };

export type Block = {
  id: number;
  command: string | null;
  prompt: PromptParts | null;
  suffix?: string;
  lines: Line[];
};

/**
 * What a command prints: text, or a view that builds JSX. Commands run in
 * event handlers, outside any reactive owner, so they hand over views and the
 * terminal builds the JSX when it renders the line.
 *
 * A view gets the messages of the active language, read as it renders: switch
 * languages and everything already printed is said again in the new one. So
 * commands put words in views, `(m) => m.whois.usage`, never in plain strings.
 */
export type Content = string | number | ((m: Messages) => JSX.Element);

const show = (c: Content | undefined): JSX.Element => (typeof c === "function" ? c(t()) : c);

export type Task = {
  done(detail?: Content, tone?: Tone): void;
  fail(detail: Content): void;
};

export type IO = {
  print(text: Content, tone?: Tone): void;
  blank(): void;
  /** Two aligned columns: a dim label and its value. */
  kv(rows: ReadonlyArray<readonly [label: Content, value: Content, tone?: Tone]>): void;
  /** A line with a spinner that turns into ✓ or ✗ when the work settles. */
  task(label: Content): Task;
  node(view: () => JSX.Element): void;
  /**
   * Waits for the user: Enter (or the "next" button) resolves "next", Esc
   * "quit". The input line shows what to press meanwhile.
   */
  waitKey(): Promise<"next" | "quit">;
  /** Runs another command as if typed, under the same ^C, without adding to history. */
  exec(input: string): Promise<void>;
  /** Aborts when the user presses ^C. */
  signal: AbortSignal;
};

export type Command = {
  name: string;
  /** In the active language; read where it is shown. */
  summary: () => string;
  /** Arguments, e.g. "<ip|asn|domain>". A command with required arguments is inserted, not run, from the palette. */
  args?: string;
  aliases?: string[];
  /** Tab completion for the argument being typed. */
  complete?: (partial: string) => string[];
  run(args: string[], io: IO): void | Promise<void>;
};

export type PromptParts = { user: string; host: string; cwd: string };

const toneClass = (tone?: Tone) => (tone ? `tone-${tone}` : undefined);

export function PromptText(props: PromptParts) {
  return (
    <span class="select-none">
      <span class="tone-prompt">
        {props.user}@{props.host}
      </span>{" "}
      <span class="tone-info">{props.cwd}</span> <span class="tone-dim">%</span>
    </span>
  );
}

/** Splits a command line into words, keeping quoted strings together. */
export function tokenize(input: string): string[] {
  const out: string[] = [];
  for (const m of input.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) out.push(m[1] ?? m[2] ?? m[3] ?? "");
  return out;
}

export type TerminalOptions = {
  commands: () => Command[];
  prompt: () => PromptParts;
  /**
   * Prints the first screen. It runs before the line list becomes a signal,
   * so whatever it prints (synchronously) is part of the server render and
   * hydrates as is.
   */
  boot?: (terminal: { io: IO; run: (input: string) => Promise<void> }) => void;
};

export function createTerminal(options: TerminalOptions) {
  let buffer: Line[] = [];
  let blockBuffer: Block[] = [];
  let nextId = 0;
  let nextBlockId = 0;
  let setLines: (lines: Line[]) => void = () => {};
  let setBlocks: (blocks: Block[]) => void = () => {};
  const [busy, setBusy] = createSignal(false);
  const [draft, setDraft] = createSignal("");
  const [waiting, setWaiting] = createSignal(false);
  let keyWaiter: ((key: "next" | "quit") => void) | null = null;

  let controller: AbortController | null = null;
  const history: string[] = [];
  let cursor = 0; // history position; history.length means "the line being typed"
  let stash = ""; // what was typed before walking into history

  const sync = () => {
    setLines(buffer);
    setBlocks(blockBuffer);
  };

  const append = (view: () => JSX.Element) => {
    const line: Line = { id: nextId++, view };
    buffer = [...buffer, line];
    if (!blockBuffer.length) {
      blockBuffer = [{ id: nextBlockId++, command: null, prompt: null, lines: [line] }];
    } else {
      const last = blockBuffer[blockBuffer.length - 1]!;
      blockBuffer = [...blockBuffer.slice(0, -1), { ...last, lines: [...last.lines, line] }];
    }
    sync();
  };

  const clear = () => {
    buffer = [];
    blockBuffer = [];
    sync();
  };

  const makeIO = (signal: AbortSignal): IO => ({
    signal,
    print: (text, tone) =>
      append(() => <div class={`term-line whitespace-pre-wrap break-words ${toneClass(tone) ?? ""}`}>{show(text)}</div>),
    blank: () => append(() => <div class="h-[1.6em]" aria-hidden="true" />),
    // A grid, not space padding: CJK labels are double width in a monospace font.
    kv: (rows) => {
      append(() => (
        <div class="term-line grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch]">
          <For each={rows}>
            {(row) => (
              <>
                <span class="tone-dim whitespace-pre">{show(row[0])}</span>
                <span class={`min-w-0 whitespace-pre-wrap wrap-anywhere ${toneClass(row[2]) ?? ""}`}>{show(row[1])}</span>
              </>
            )}
          </For>
        </div>
      ));
    },
    task: (label) => {
      type State = { status: "run" | "ok" | "fail"; detail?: Content; tone?: Tone };
      const [state, setState] = createSignal<State>({ status: "run" });
      append(() => (
        <div class="term-line flex gap-2 whitespace-pre-wrap" aria-live="polite">
          <span class="w-3 shrink-0 text-center">
            {state().status === "run" ? (
              <span class="term-spinner tone-info" aria-label={t().term.spinRunning} />
            ) : state().status === "ok" ? (
              <span class="tone-ok" aria-label={t().term.spinDone}>✓</span>
            ) : (
              <span class="tone-err" aria-label={t().term.spinFailed}>✗</span>
            )}
          </span>
          <span class="min-w-0 break-words">
            {show(label)}
            {state().detail != null ? (
              <span class={toneClass(state().status === "fail" ? "err" : (state().tone ?? "dim"))}>
                {"  "}
                {show(state().detail)}
              </span>
            ) : null}
          </span>
        </div>
      ));
      let settled = false;
      return {
        done: (detail, tone) => {
          if (settled) return;
          settled = true;
          setState({ status: "ok", detail, tone });
        },
        fail: (detail) => {
          if (settled) return;
          settled = true;
          setState({ status: "fail", detail });
        },
      };
    },
    node: (view) => append(view),
    waitKey: () =>
      new Promise((resolve) => {
        if (signal.aborted) return resolve("quit");
        const done = (key: "next" | "quit") => {
          signal.removeEventListener("abort", onAbort);
          keyWaiter = null;
          setWaiting(false);
          resolve(key);
        };
        const onAbort = () => done("quit");
        signal.addEventListener("abort", onAbort);
        keyWaiter = done;
        setWaiting(true);
      }),
    exec: async (input) => {
      echo(input);
      const [name = "", ...args] = tokenize(input);
      const command = find(name);
      if (!command) return;
      await command.run(args, makeIO(signal));
    },
  });

  const find = (name: string) => {
    const n = name.toLowerCase();
    return options.commands().find((c) => c.name === n || c.aliases?.includes(n));
  };

  const echo = (text: string, suffix?: string) => {
    const prompt = options.prompt();
    const line: Line = {
      id: nextId++,
      view: () => (
        <div class="term-line mt-1 whitespace-pre-wrap break-words first:mt-0">
          <PromptText {...prompt} /> <span>{text}</span>
          {suffix ? <span class="tone-dim">{suffix}</span> : null}
        </div>
      ),
    };
    buffer = [...buffer, line];
    blockBuffer = [...blockBuffer, { id: nextBlockId++, command: text, prompt, suffix, lines: [] }];
    sync();
  };

  /** Runs a command line as if typed. Resolves when the command finishes. */
  async function run(input: string) {
    const text = input.trim();
    echo(text);
    cursor = history.length;
    if (!text) return;
    if (history.at(-1) !== text) history.push(text);
    cursor = history.length;
    stash = "";

    const [name = "", ...args] = tokenize(text);
    const command = find(name);
    if (!command) {
      makeIO(new AbortController().signal).print((m) => m.term.notFound(name), "err");
      makeIO(new AbortController().signal).print((m) => <span>{rich(m.term.tryHelp)}</span>, "dim");
      return;
    }
    const current = new AbortController();
    const io = makeIO(current.signal);
    const fail = (err: unknown) => {
      if (!current.signal.aborted) io.print(err instanceof Error ? err.message : String(err), "err");
    };
    // A synchronous command prints and returns without ever marking the
    // terminal busy, so it can run during the server render.
    let result: void | Promise<void>;
    try {
      result = command.run(args, io);
    } catch (err) {
      return fail(err);
    }
    if (!(result instanceof Promise)) return;
    controller = current;
    setBusy(true);
    try {
      await result;
    } catch (err) {
      fail(err);
    } finally {
      if (controller === current) controller = null;
      setBusy(false);
    }
  }

  /** ^C: cancel the running command, or drop the line being typed. */
  function interrupt() {
    if (controller) {
      controller.abort();
      makeIO(controller.signal).print("^C", "dim");
      return;
    }
    echo(draft(), "^C");
    setDraft("");
    cursor = history.length;
  }

  function historyStep(delta: -1 | 1) {
    if (!history.length) return;
    if (cursor === history.length) stash = draft();
    cursor = Math.min(history.length, Math.max(0, cursor + delta));
    setDraft(cursor === history.length ? stash : history[cursor]!);
  }

  /** Tab: complete a command name, or the command's argument; with several matches, list them. */
  function complete() {
    const value = draft();
    const space = value.search(/\s/);
    let head = "";
    let partial = value;
    let candidates: string[];
    if (space === -1) {
      candidates = options.commands().flatMap((c) => [c.name, ...(c.aliases ?? [])]);
    } else {
      const command = find(value.slice(0, space));
      if (!command?.complete) return;
      head = value.slice(0, value.lastIndexOf(" ") + 1);
      partial = value.slice(head.length);
      candidates = command.complete(partial);
    }
    const matches = [...new Set(candidates)].filter((n) => n.toLowerCase().startsWith(partial.toLowerCase()));
    if (matches.length === 1) setDraft(`${head}${matches[0]} `);
    else if (matches.length > 1) {
      echo(value);
      makeIO(new AbortController().signal).print(matches.join("   "), "dim");
      let prefix = matches[0]!;
      for (const m of matches) while (!m.toLowerCase().startsWith(prefix.toLowerCase())) prefix = prefix.slice(0, -1);
      setDraft(head + (prefix.length > partial.length ? prefix : partial));
    }
  }

  /** Warp/fish-style inline autosuggestion from history, commands, and subcommands. */
  function suggest(value = draft()): {
    /** Full text to fill in on ArrowRight / accept, or null if only showing an arg/summary hint. */
    completion: string | null;
    /** Ghost text rendered right after the user's input. */
    suffix: string;
    /** Matched command signature + localized summary shown below the input. */
    signature: string | null;
    summary: string | null;
  } | null {
    if (!value) return null;
    const lower = value.toLowerCase();

    // 1. Most recent matching command from history.
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i]!;
      if (h.length > value.length && h.toLowerCase().startsWith(lower)) {
        const cmd = find(h.split(/\s+/)[0] ?? "");
        return {
          completion: h,
          suffix: h.slice(value.length),
          signature: cmd ? [cmd.name, cmd.args].filter(Boolean).join(" ") : null,
          summary: cmd ? cmd.summary() : null,
        };
      }
    }

    const space = value.search(/\s/);
    const cmds = options.commands();

    // 2. Completing a command name (or alias).
    if (space === -1) {
      const exact = find(value);
      if (exact) {
        return {
          completion: null,
          suffix: exact.args ? ` ${exact.args}` : "",
          signature: [exact.name, exact.args].filter(Boolean).join(" "),
          summary: exact.summary(),
        };
      }
      // Prefer primary command names over aliases.
      const primary = cmds.find((c) => c.name.toLowerCase().startsWith(lower));
      if (primary) {
        return {
          completion: primary.name,
          suffix: primary.name.slice(value.length),
          signature: [primary.name, primary.args].filter(Boolean).join(" "),
          summary: primary.summary(),
        };
      }
      for (const c of cmds) {
        const alias = (c.aliases ?? []).find((a) => a.toLowerCase().startsWith(lower));
        if (alias) {
          return {
            completion: alias,
            suffix: alias.slice(value.length),
            signature: [c.name, c.args].filter(Boolean).join(" "),
            summary: c.summary(),
          };
        }
      }
      return null;
    }

    // 3. Completing a subcommand or argument after a space.
    const cmd = find(value.slice(0, space));
    if (!cmd) return null;
    const head = value.slice(0, value.lastIndexOf(" ") + 1);
    const partial = value.slice(head.length);
    const signature = [cmd.name, cmd.args].filter(Boolean).join(" ");
    const summary = cmd.summary();

    if (cmd.complete) {
      const candidates = [...new Set(cmd.complete(partial))];
      const match = candidates.find((c) => c.toLowerCase().startsWith(partial.toLowerCase()) && c.length > partial.length);
      if (match) {
        return {
          completion: head + match,
          suffix: match.slice(partial.length),
          signature,
          summary,
        };
      }
    }

    // Show the command's argument syntax as a non-accepting ghost placeholder right after the space.
    return {
      completion: null,
      suffix: !partial && cmd.args ? cmd.args : "",
      signature,
      summary,
    };
  }

  // Boot output is a snapshot of the first request, so its reads are deliberately untracked.
  untrack(() => options.boot?.({ io: makeIO(new AbortController().signal), run }));
  const [lines, writeLines] = createSignal<Line[]>(buffer);
  const [blocks, writeBlocks] = createSignal<Block[]>(blockBuffer);
  setLines = (next) => writeLines(next);
  setBlocks = (next) => writeBlocks(next);

  /** A key for a command waiting in waitKey(); false when none is waiting. */
  function press(key: "next" | "quit") {
    if (!keyWaiter) return false;
    keyWaiter(key);
    return true;
  }

  return {
    lines,
    blocks,
    busy,
    waiting,
    press,
    draft,
    setDraft,
    run,
    interrupt,
    clear,
    historyStep,
    complete,
    suggest,
    history: () => [...history],
    /** Prints without running a command. */
    io: () => makeIO(new AbortController().signal),
  };
}

export type Terminal = ReturnType<typeof createTerminal>;
