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
import { pad } from "./format";

export type Tone = "ok" | "warn" | "err" | "info" | "dim" | "prompt";

export type Line = { id: number; view: () => JSX.Element };

/**
 * What a command prints: text, or a view that builds JSX. Commands run in
 * event handlers, outside any reactive owner, so they hand over views and the
 * terminal builds the JSX when it renders the line.
 */
export type Content = string | number | (() => JSX.Element);

const show = (c: Content | undefined): JSX.Element => (typeof c === "function" ? c() : c);

export type Task = {
  done(detail?: Content, tone?: Tone): void;
  fail(detail: Content): void;
};

export type IO = {
  print(text: Content, tone?: Tone): void;
  blank(): void;
  /** Two aligned columns: a dim label and its value. */
  kv(rows: ReadonlyArray<readonly [label: string, value: Content, tone?: Tone]>): void;
  /** A line with a spinner that turns into ✓ or ✗ when the work settles. */
  task(label: Content): Task;
  node(view: () => JSX.Element): void;
  /** Aborts when the user presses ^C. */
  signal: AbortSignal;
};

export type Command = {
  name: string;
  summary: string;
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
  let nextId = 0;
  let setLines: (lines: Line[]) => void = () => {};
  const [busy, setBusy] = createSignal(false);
  const [draft, setDraft] = createSignal("");

  let controller: AbortController | null = null;
  const history: string[] = [];
  let cursor = 0; // history position; history.length means "the line being typed"
  let stash = ""; // what was typed before walking into history

  const append = (view: () => JSX.Element) => {
    buffer = [...buffer, { id: nextId++, view }];
    setLines(buffer);
  };

  const clear = () => {
    buffer = [];
    setLines(buffer);
  };

  const makeIO = (signal: AbortSignal): IO => ({
    signal,
    print: (text, tone) =>
      append(() => <div class={`term-line whitespace-pre-wrap break-words ${toneClass(tone) ?? ""}`}>{show(text)}</div>),
    blank: () => append(() => <div class="h-[1.6em]" aria-hidden="true" />),
    kv: (rows) => {
      const width = Math.max(...rows.map((r) => r[0].length)) + 3;
      append(() => (
        <div class="term-line">
          <For each={rows}>
            {(row) => (
              <div class="flex whitespace-pre-wrap break-all">
                <span class="tone-dim shrink-0">{pad(row[0], width)}</span>
                <span class={toneClass(row[2])}>{show(row[1])}</span>
              </div>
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
              <span class="term-spinner tone-info" aria-label="running" />
            ) : state().status === "ok" ? (
              <span class="tone-ok" aria-label="done">✓</span>
            ) : (
              <span class="tone-err" aria-label="failed">✗</span>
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
  });

  const find = (name: string) => {
    const n = name.toLowerCase();
    return options.commands().find((c) => c.name === n || c.aliases?.includes(n));
  };

  const echo = (text: string, suffix?: string) => {
    const prompt = options.prompt();
    append(() => (
      <div class="term-line mt-1 whitespace-pre-wrap break-words first:mt-0">
        <PromptText {...prompt} /> <span>{text}</span>
        {suffix ? <span class="tone-dim">{suffix}</span> : null}
      </div>
    ));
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
      makeIO(new AbortController().signal).print(`command not found: ${name}`, "err");
      makeIO(new AbortController().signal).print("type help to see what is here", "dim");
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

  // Boot output is a snapshot of the first request, so its reads are deliberately untracked.
  untrack(() => options.boot?.({ io: makeIO(new AbortController().signal), run }));
  const [lines, writeLines] = createSignal<Line[]>(buffer);
  setLines = (next) => writeLines(next);

  return {
    lines,
    busy,
    draft,
    setDraft,
    run,
    interrupt,
    clear,
    historyStep,
    complete,
    history: () => [...history],
    /** Prints without running a command. */
    io: () => makeIO(new AbortController().signal),
  };
}

export type Terminal = ReturnType<typeof createTerminal>;
