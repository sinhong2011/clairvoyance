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
import { LanguagesIcon, PaletteIcon, SearchIcon, TerminalIcon } from "@ashlar-ui/ui/icons";
import type { Connection } from "@clairvoyance/core";
import { createSignal, For, onSettled, Show } from "solid-js";
import { createAppearance } from "../lib/appearance";
import { createCommands } from "../lib/commands";
import { adoptLocaleFromUrl, LOCALE_NAMES, locale, t } from "../lib/i18n";
import { rich } from "../lib/i18n/rich";
import type { BrowserInfo, ProbeState } from "../lib/probe";
import { createTerminal, type PromptParts } from "../lib/terminal";
import { Inspector } from "./Inspector";
import { LanguagePicker } from "./LanguagePicker";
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
  const [languagesOpen, setLanguagesOpen] = createSignal(false);
  const theme = useTheme();
  const appearance = createAppearance();
  const openThemePicker = () => {
    setPaletteOpen(false);
    // Let the command palette close first, so focus returns to the right place.
    requestAnimationFrame(() => setThemesOpen(true));
  };
  const openLanguagePicker = () => {
    setPaletteOpen(false);
    requestAnimationFrame(() => setLanguagesOpen(true));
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
          <span class="tone-prompt font-semibold">◉ clairvoyance</span> <span class="tone-dim">v0.0 · {t().chrome.tagline}</span>
        </span>
      ));
      io.print(() => (
        <span class="tone-dim">{rich(t().chrome.bootHint)}</span>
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
    adoptLocaleFromUrl();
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
      <main class="flex min-h-0 flex-1 flex-col p-2 sm:p-6 lg:p-8">
        <WindowFrame class="mx-auto flex h-[calc(100svh-3rem)] max-h-[60rem] min-h-[34rem] w-full max-w-7xl sm:h-[calc(100svh-5rem)] lg:h-[calc(100svh-6rem)]">
          {/* The window's own bar holds what a page header would: name, command palette, light/dark. */}
          <WindowFrameBar>
            <WindowFrameTitle align="center" class="flex items-center gap-1.5">
              <img src="/favicon.svg" alt="" class="size-3.5 shrink-0 rounded-[3px]" />
              <span class="truncate">
                {prompt().user}@{prompt().host} — clairvoyance
              </span>
            </WindowFrameTitle>
            <WindowFrameActions class="gap-1">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label={t().chrome.runCommand}
                class="flex h-6 items-center gap-1.5 rounded-md px-1.5 text-ui-xs text-muted-foreground transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border"
              >
                <SearchIcon size={13} />
                <span class="hidden lg:inline">{t().chrome.runCommand}</span>
                <Kbd keys={["mod", "K"]} size="sm" class="hidden sm:inline-flex" />
              </button>
              {/* A theme with a single variant decides light or dark itself. */}
              <Show when={appearance.current().variants.length !== 1}>
                <ThemeToggle variant="ghost" iconSize={14} class="size-6 rounded-md" />
              </Show>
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
              languageName={LOCALE_NAMES[locale()].native}
              languageShort={LOCALE_NAMES[locale()].short}
              onLanguageClick={openLanguagePicker}
            />
          </WindowFrameBody>
        </WindowFrame>
        <p class="mx-auto mt-3 max-w-7xl px-1 text-center text-ui-xs text-muted-foreground">
          {t().chrome.footer}
        </p>
      </main>

      <CommandDialog open={paletteOpen()} onOpenChange={setPaletteOpen} title={t().palette.title} class="bg-popover">
        <CommandInput placeholder={t().palette.placeholder} />
        <CommandList>
          <CommandEmpty>{t().palette.empty}</CommandEmpty>
          <CommandGroup heading={t().palette.appearance}>
            <CommandItem
              value="color theme"
              keywords={["theme", "colour", "dark", "light", "editor", t().palette.colorTheme]}
              onSelect={openThemePicker}
            >
              <PaletteIcon />
              <span>{t().palette.colorTheme}</span>
              <span class="truncate text-muted-foreground">{appearance.current().name}</span>
            </CommandItem>
            <CommandItem value="language" keywords={["lang", "locale", "i18n", t().palette.language]} onSelect={openLanguagePicker}>
              <LanguagesIcon />
              <span>{t().palette.language}</span>
              <span class="truncate text-muted-foreground">{LOCALE_NAMES[locale()].native}</span>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading={t().palette.commands}>
            <For each={commands}>
              {(cmd) => (
                <CommandItem value={cmd.name} keywords={cmd.aliases ?? []} onSelect={() => runFromPalette(cmd.name)}>
                  <TerminalIcon />
                  <span class="font-mono">{cmd.name}</span>
                  <span class="truncate text-muted-foreground">{cmd.summary()}</span>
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

      <LanguagePicker
        open={languagesOpen()}
        onOpenChange={(open) => {
          setLanguagesOpen(open);
          if (!open) requestAnimationFrame(focusInput);
        }}
      />
    </div>
  );
}

