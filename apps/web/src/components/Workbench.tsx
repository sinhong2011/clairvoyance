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
import { SegmentedControl } from "@ashlar-ui/ui/components/segmented-control";
import { LanguagesIcon, PaletteIcon, SearchIcon, ShieldIcon, TerminalIcon, TypeIcon } from "@ashlar-ui/ui/icons";
import { cn } from "@ashlar-ui/ui/lib/utils";
import type { Connection } from "@clairvoyance/core";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { createAppearance } from "../lib/appearance";
import { computeFingerprint, createCommands, type Session } from "../lib/commands";
import type { DnsLeakResult } from "../lib/dnsleak";
import type { Fingerprint } from "../lib/fingerprint";
import { createFontSettings } from "../lib/font-settings";
import { describeSettings } from "../lib/fonts";
import { adoptLocaleFromUrl, LOCALE_NAMES, locale, t } from "../lib/i18n";
import { takeShortcut } from "../lib/install";
import { rich } from "../lib/i18n/rich";
import type { BrowserInfo, Check, ProbeState } from "../lib/probe";
import { createTerminal, type PromptParts } from "../lib/terminal";
import type { WebRTCResult } from "../lib/webrtc";
import { FontPicker } from "./FontPicker";
import { Inspector } from "./Inspector";
import { LanguagePicker } from "./LanguagePicker";
import { StatusBar } from "./StatusBar";
import { TerminalPane } from "./TerminalPane";
import { ThemePicker } from "./ThemePicker";
import { TouchBar } from "./TouchBar";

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
  const [fontsOpen, setFontsOpen] = createSignal(false);
  const [webrtc, setWebrtc] = createSignal<Check<WebRTCResult>>({ status: "idle" });
  const [dns, setDns] = createSignal<Check<DnsLeakResult>>({ status: "idle" });
  const [fingerprint, setFingerprint] = createSignal<Check<Fingerprint>>({ status: "idle" });
  /** On a phone the terminal and the inspector take turns filling the window. */
  const [mobileView, setMobileView] = createSignal<"terminal" | "inspector">("terminal");
  const theme = useTheme();
  const appearance = createAppearance();
  const fonts = createFontSettings();
  const openThemePicker = () => {
    setPaletteOpen(false);
    // Let the command palette close first, so focus returns to the right place.
    requestAnimationFrame(() => setThemesOpen(true));
  };
  const openLanguagePicker = () => {
    setPaletteOpen(false);
    requestAnimationFrame(() => setLanguagesOpen(true));
  };
  const openFontPicker = () => {
    setPaletteOpen(false);
    requestAnimationFrame(() => setFontsOpen(true));
  };
  let input: HTMLInputElement | undefined;

  const prompt = (): PromptParts => ({
    user: "visitor",
    host: props.connection?.edge.colo?.toLowerCase() ?? "edge",
    cwd: "~",
  });

  const session: Session = {
    connection: () => props.connection,
    v4,
    setV4,
    v6,
    setV6,
    browser,
    setBrowser,
    webrtc,
    setWebrtc,
    dns,
    setDns,
    fingerprint,
    setFingerprint,
    fonts,
    openFontPicker,
    setTheme: (mode) => theme.setTheme(mode),
    appearance,
    openThemePicker,
    clear: () => terminal.clear(),
    history: () => terminal.history(),
  };
  const commands = createCommands(session);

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
      io.print(() => <span class="tone-dim">{rich(t().chrome.privacyHint)}</span>);
      // Printed in the server render, so the IP is on screen before any script runs.
      void run("whoami");
    },
  });

  /**
   * Focus the command line. On a touch screen that raises the keyboard over the
   * results, so there it only happens when there is something to type (force).
   */
  const focusInput = (force = false) => {
    if (!force && matchMedia("(pointer: coarse)").matches) return;
    input?.focus({ preventScroll: true });
  };
  const fontName = () => describeSettings(fonts.settings()).split(" · ")[0]!;
  const viewOptions = createMemo(() => [
    { value: "terminal" as const, label: t().mobile.terminal },
    { value: "inspector" as const, label: t().inspector.title },
  ]);
  /** From the inspector's Run buttons: on a phone, switch to the terminal to watch it. */
  const runFromInspector = (cmd: string) => {
    setMobileView("terminal");
    void terminal.run(cmd);
    requestAnimationFrame(() => focusInput());
  };

  const runFromPalette = (name: string) => {
    setPaletteOpen(false);
    setMobileView("terminal");
    const cmd = commands.find((c) => c.name === name);
    if (cmd?.args?.startsWith("<")) {
      terminal.setDraft(`${cmd.name} `);
      requestAnimationFrame(() => focusInput(true));
      return;
    }
    void terminal.run(name);
    requestAnimationFrame(() => focusInput());
  };

  onSettled(() => {
    adoptLocaleFromUrl();
    focusInput();
    // The browser-only checks start as soon as the page is interactive. The
    // fingerprint is computed quietly for the inspector; the DNS test talks to
    // third parties, so it waits to be asked for.
    // An app shortcut (?run=speed …) runs once the first checks are done.
    const shortcut = takeShortcut();
    if (shortcut && !shortcut.run) terminal.setDraft(shortcut.command);
    void terminal.run("probe").then(() => {
      computeFingerprint(session);
      if (shortcut?.run) void terminal.run(shortcut.command);
    });

    // iOS keeps the layout viewport when the keyboard opens; size the window
    // to the visible part instead, so the input line stays above the keyboard.
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv) return;
      const root = document.documentElement;
      root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
      // iOS keeps innerHeight when the keyboard opens; only the visual viewport shrinks.
      root.toggleAttribute("data-keyboard", window.innerHeight - vv.height > 120);
      if (vv.offsetTop > 0) window.scrollTo(0, 0);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);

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
    return () => {
      window.removeEventListener("keydown", onKey);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  });

  return (
    <div class="canvas flex min-h-svh flex-col">
      <main class="flex min-h-0 flex-1 flex-col px-[max(0.25rem,env(safe-area-inset-left))] pt-(--safe-top) pb-(--safe-bottom) sm:p-6 lg:p-8">
        <h1 class="sr-only">{t().seo.h1}</h1>
        {/* A phone gets the whole visible screen (above the keyboard, inside the safe area); larger screens a floating window. */}
        <WindowFrame class="mx-auto flex h-[calc(var(--vvh,100dvh)-var(--safe-top)-var(--safe-bottom))] min-h-[22rem] w-full max-w-7xl sm:h-[calc(100svh-5rem)] sm:max-h-[60rem] sm:min-h-[34rem] lg:h-[calc(100svh-6rem)]">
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
                class="flex h-6 items-center gap-1.5 rounded-md px-1.5 text-ui-xs text-muted-foreground pointer-coarse:h-8 pointer-coarse:px-2 transition-colors duration-instant hover:bg-fill-hover hover:text-foreground focus-key:focus-border"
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
            {/* Below md the terminal and the inspector are tabs; from md they sit side by side. */}
            <div class="flex shrink-0 items-center justify-center border-b border-border-subtle px-2 py-1.5 md:hidden">
              <SegmentedControl
                size="sm"
                block
                class="w-full max-w-xs"
                ariaLabel={t().mobile.views}
                value={mobileView()}
                onChange={(v) => setMobileView(v)}
                options={viewOptions()}
              />
            </div>
            <div class="flex min-h-0 flex-1 flex-col md:flex-row">
              <div class={cn("flex min-h-0 min-w-0 flex-1 flex-col", mobileView() === "inspector" && "max-md:hidden")}>
                <TerminalPane terminal={terminal} prompt={prompt()} ref={(el) => (input = el)} class="min-h-0 flex-1" />
                <TouchBar terminal={terminal} focusInput={focusInput} class="max-md:flex hidden pointer-coarse:flex" />
              </div>
              <Inspector
                connection={props.connection}
                v4={v4()}
                v6={v6()}
                browser={browser()}
                webrtc={webrtc()}
                dns={dns()}
                fingerprint={fingerprint()}
                onRun={runFromInspector}
                class={cn(
                  "min-h-0 flex-1 md:w-80 md:flex-none md:border-s md:border-border-subtle lg:w-88",
                  mobileView() === "terminal" && "max-md:hidden",
                )}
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
              fontName={describeSettings(fonts.settings())}
              fontShort={fontName()}
              onFontClick={openFontPicker}
            />
          </WindowFrameBody>
        </WindowFrame>
        <footer class="mx-auto mt-3 max-w-7xl px-1 text-center text-ui-xs text-muted-foreground">
          <p>{t().seo.features}</p>
          <p class="mt-1">{t().chrome.footer}</p>
        </footer>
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
            <CommandItem value="terminal font" keywords={["font", "typeface", "maple", "mono", "size", "ligatures", t().palette.font]} onSelect={openFontPicker}>
              <TypeIcon />
              <span>{t().palette.font}</span>
              <span class="truncate text-muted-foreground">{describeSettings(fonts.settings())}</span>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading={t().palette.privacy}>
            <CommandItem
              value="privacy check"
              keywords={["leak", "webrtc", "dns", "fingerprint", "vpn", t().palette.runPrivacy]}
              onSelect={() => runFromPalette("privacy")}
            >
              <ShieldIcon />
              <span>{t().palette.runPrivacy}</span>
              <span class="truncate text-muted-foreground">{t().palette.privacyWhat}</span>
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
          if (!open) requestAnimationFrame(() => focusInput());
        }}
        appearance={appearance}
      />

      <FontPicker
        open={fontsOpen()}
        onOpenChange={(open) => {
          setFontsOpen(open);
          if (!open) requestAnimationFrame(() => focusInput());
        }}
        fonts={fonts}
        onCustom={() => {
          setFontsOpen(false);
          setMobileView("terminal");
          terminal.setDraft('font "');
          requestAnimationFrame(() => focusInput(true));
        }}
      />

      <LanguagePicker
        open={languagesOpen()}
        onOpenChange={(open) => {
          setLanguagesOpen(open);
          if (!open) requestAnimationFrame(() => focusInput());
        }}
      />
    </div>
  );
}

