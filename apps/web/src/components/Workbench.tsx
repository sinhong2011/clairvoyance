import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@ashlar-ui/ui/components/command";
import { Kbd } from "@ashlar-ui/ui/components/kbd";
import { ThemeToggle, useTheme } from "@ashlar-ui/ui/components/theme-toggle";
import { WindowFrame, WindowFrameActions, WindowFrameBar, WindowFrameBody, WindowFrameTitle } from "@ashlar-ui/ui/components/window-frame";
import { PaletteIcon, SearchIcon, TerminalIcon } from "@ashlar-ui/ui/icons";
import type { Connection } from "@clairvoyance/core";
import { createSignal, For, onSettled, Show } from "solid-js";
import { createAppearance } from "../lib/appearance";
import { createCommands } from "../lib/commands";
import type { BrowserInfo, ProbeState } from "../lib/probe";
import { createTerminal, type PromptParts } from "../lib/terminal";
import { Inspector } from "./Inspector";
import { StatusBar } from "./StatusBar";
import { TerminalPane } from "./TerminalPane";
import { ThemePicker } from "./ThemePicker";

/**
 * The page: a design-tool canvas holding one terminal window, with an
 * inspector panel beside the shell and a status line along the bottom.
 */
export function Workbench(props: { connection: Connection | null }) {
  const [v4, setV4] = createSignal<ProbeState>({ status: "idle" });
  const [v6, setV6] = createSignal<ProbeState>({ status: "idle" });
  const [browser, setBrowser] = createSignal<BrowserInfo | null>(null);
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [themesOpen, setThemesOpen] = createSignal(false);
  const theme = useTheme();
  const appearance = createAppearance();
  const openThemePicker = () => {
    setPaletteOpen(false);
    // Let the command palette close first, so focus returns to the right place.
    requestAnimationFrame(() => setThemesOpen(true));
  };
  let input: HTMLInputElement | undefined;

  const prompt = (): PromptParts => ({
    user: "visitor",
    host: props.connection?.edge.colo?.toLowerCase() ?? "edge",
    cwd: "~",
  });

  const commands = createCommands({
    connection: () => props.connection,
    v4,
    setV4,
    v6,
    setV6,
    browser,
    setBrowser,
    setTheme: (mode) => theme.setTheme(mode),
    appearance,
    openThemePicker,
    clear: () => terminal.clear(),
    history: () => terminal.history(),
  });

  const terminal = createTerminal({
    commands: () => commands,
    prompt,
    boot: ({ io, run }) => {
      io.print(() => (
        <span>
          <span class="tone-prompt font-semibold">◉ clairvoyance</span> <span class="tone-dim">v0.0 · see your connection the way the network does</span>
        </span>
      ));
      io.print(() => (
        <span class="tone-dim">
          type <span class="text-foreground">help</span>, or press <span class="text-foreground">⌘K</span> for the palette
        </span>
      ));
      // Printed in the server render, so the IP is on screen before any script runs.
      void run("whoami");
    },
  });

  const focusInput = () => input?.focus({ preventScroll: true });

  const runFromPalette = (name: string) => {
    setPaletteOpen(false);
    const cmd = commands.find((c) => c.name === name);
    if (cmd?.args?.startsWith("<")) {
      terminal.setDraft(`${cmd.name} `);
      requestAnimationFrame(focusInput);
      return;
    }
    void terminal.run(name);
    requestAnimationFrame(focusInput);
  };

  onSettled(() => {
    focusInput();
    // The browser-only checks start as soon as the page is interactive.
    void terminal.run("probe");

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, [contenteditable=true]");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        focusInput();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div class="canvas flex min-h-svh flex-col">
      <header class="flex h-12 shrink-0 items-center gap-3 border-b border-border-subtle bg-background/80 px-3 backdrop-blur-md sm:px-4">
        <a href="/" class="flex items-center gap-2 text-ui font-semibold">
          <img src="/favicon.svg" alt="" class="size-5 rounded-[5px]" />
          clairvoyance
        </a>
        <span class="hidden text-ui-sm text-muted-foreground sm:inline">/</span>
        <span class="hidden text-ui-sm text-muted-foreground sm:inline">session</span>
        <div class="ms-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            class="flex h-7 items-center gap-2 rounded-control-md bg-secondary px-2 text-ui-sm text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border sm:w-56"
          >
            <SearchIcon size={14} />
            <span class="hidden sm:inline">Run a command…</span>
            <Kbd keys={["mod", "K"]} size="sm" class="ms-auto hidden sm:inline-flex" />
          </button>
          <button
            type="button"
            onClick={openThemePicker}
            aria-label={`Color theme: ${appearance.current().name}`}
            class="flex h-7 items-center gap-1.5 rounded-lg px-2 text-ui-sm text-muted-foreground transition-colors duration-instant hover:bg-secondary hover:text-foreground focus-key:focus-border"
          >
            <PaletteIcon size={15} />
            <span class="hidden md:inline">{appearance.current().name}</span>
          </button>
          {/* A theme with a single variant decides light or dark itself. */}
          <Show when={appearance.current().variants.length !== 1}>
            <ThemeToggle variant="ghost" />
          </Show>
        </div>
      </header>

      <main class="flex min-h-0 flex-1 flex-col p-2 sm:p-6 lg:p-8">
        <WindowFrame class="mx-auto flex h-[calc(100svh-4rem)] max-h-[60rem] min-h-[34rem] w-full max-w-7xl sm:h-[calc(100svh-6rem)] lg:h-[calc(100svh-7rem)]">
          <WindowFrameBar>
            <WindowFrameTitle align="center">
              {prompt().user}@{prompt().host} — clairvoyance
            </WindowFrameTitle>
            <WindowFrameActions class="gap-2 text-muted-foreground">
              <TerminalIcon size={14} aria-hidden="true" />
            </WindowFrameActions>
          </WindowFrameBar>
          <WindowFrameBody class="flex flex-col">
            <div class="flex min-h-0 flex-1 flex-col md:flex-row">
              <TerminalPane terminal={terminal} prompt={prompt()} ref={(el) => (input = el)} class="min-h-[18rem] flex-1" />
              <Inspector
                connection={props.connection}
                v4={v4()}
                v6={v6()}
                browser={browser()}
                class="max-h-[45%] border-t border-border-subtle md:max-h-none md:w-80 md:border-t-0 md:border-s lg:w-88"
              />
            </div>
            <StatusBar
              connection={props.connection}
              v4={v4()}
              v6={v6()}
              busy={terminal.busy()}
              themeName={appearance.current().name}
              onThemeClick={openThemePicker}
            />
          </WindowFrameBody>
        </WindowFrame>
        <p class="mx-auto mt-3 max-w-7xl px-1 text-center text-ui-xs text-muted-foreground">
          Your details come from the Cloudflare edge that answered this request. Nothing is stored.
        </p>
      </main>

      <CommandDialog open={paletteOpen()} onOpenChange={setPaletteOpen} title="Commands" class="bg-popover">
        <CommandInput placeholder="Type a command…" />
        <CommandList>
          <CommandEmpty>No command matches.</CommandEmpty>
          <CommandGroup heading="Appearance">
            <CommandItem value="color theme" keywords={["theme", "colour", "dark", "light", "editor"]} onSelect={openThemePicker}>
              <PaletteIcon />
              <span>Color theme…</span>
              <span class="truncate text-muted-foreground">{appearance.current().name}</span>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading="Commands">
            <For each={commands}>
              {(cmd) => (
                <CommandItem value={cmd.name} keywords={cmd.aliases ?? []} onSelect={() => runFromPalette(cmd.name)}>
                  <TerminalIcon />
                  <span class="font-mono">{cmd.name}</span>
                  <span class="truncate text-muted-foreground">{cmd.summary}</span>
                  {cmd.args ? <CommandShortcut class="font-mono tracking-normal">{cmd.args}</CommandShortcut> : null}
                </CommandItem>
              )}
            </For>
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <ThemePicker
        open={themesOpen()}
        onOpenChange={(open) => {
          setThemesOpen(open);
          if (!open) requestAnimationFrame(focusInput);
        }}
        appearance={appearance}
      />
    </div>
  );
}

