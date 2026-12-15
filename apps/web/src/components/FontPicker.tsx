import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, useCommand } from "@ashlar-ui/ui/components/command";
import { CheckIcon, TerminalIcon } from "@ashlar-ui/ui/icons";
import { createEffect, For, onSettled, Show } from "solid-js";
import type { FontStore } from "../lib/font-settings";
import { FONTS, loadFontFaces } from "../lib/fonts";
import { t } from "../lib/i18n";

const SAMPLE = "0O il1 {} => !=";
const CUSTOM = "__custom";

/** Highlighting a font previews it in the terminal behind the dialog. */
function LivePreview(props: { fonts: FontStore }) {
  const cmd = useCommand();
  let armed = false;
  onSettled(() => {
    // The samples are set in each font.
    loadFontFaces();
    const id = requestAnimationFrame(() => {
      const current = props.fonts.chosen().font;
      if (current !== "custom") {
        cmd.setActive(current);
        document.querySelector(`[data-slot=command-item][data-value="${current}"]`)?.scrollIntoView({ block: "nearest" });
      }
      armed = true;
    });
    return () => cancelAnimationFrame(id);
  });
  createEffect(
    () => cmd.active(),
    (active) => {
      if (!armed || !active) return;
      if (active === CUSTOM) props.fonts.endPreview();
      else props.fonts.preview(active);
    },
  );
  return null;
}

export function FontPicker(props: { open: boolean; onOpenChange: (open: boolean) => void; fonts: FontStore; onCustom: () => void }) {
  return (
    <CommandDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.fonts.endPreview();
        props.onOpenChange(open);
      }}
      title={t().font.title}
      class="bg-popover"
      commandProps={{ loop: true }}
    >
      <CommandInput placeholder={t().font.placeholder} />
      <LivePreview fonts={props.fonts} />
      <CommandList class="max-h-[min(28rem,60vh)]">
        <CommandEmpty>{t().font.empty}</CommandEmpty>
        <CommandGroup heading={t().font.builtIn}>
          <For each={FONTS}>
            {(font) => (
              <CommandItem
                value={font.id}
                keywords={[font.name, font.by]}
                onSelect={() => {
                  props.fonts.set({ font: font.id });
                  props.onOpenChange(false);
                }}
              >
                <span class="w-32 shrink-0 truncate text-ui sm:w-36" style={{ "font-family": `${font.family}, monospace` }}>
                  {font.name}
                </span>
                <span
                  class="min-w-0 truncate text-muted-foreground"
                  style={{ "font-family": `${font.family}, monospace`, "font-variant-ligatures": font.ligatures ? "normal" : "none" }}
                >
                  {SAMPLE}
                </span>
                <span class="ms-auto shrink-0 ps-3 text-ui-xs text-muted-foreground max-sm:hidden">{font.by}</span>
                <span class="w-4 shrink-0">
                  <Show when={props.fonts.settings().font === font.id}>
                    <CheckIcon size={14} class="text-foreground" />
                  </Show>
                </span>
              </CommandItem>
            )}
          </For>
        </CommandGroup>
        <CommandGroup heading={t().font.installed}>
          <CommandItem value={CUSTOM} keywords={["custom", "local", "installed", "other"]} onSelect={() => props.onCustom()}>
            <TerminalIcon />
            <span>{t().font.byName}</span>
            <span class="min-w-0 truncate text-muted-foreground">
              <Show when={props.fonts.settings().font === "custom"} fallback={'font "Berkeley Mono"'}>
                {t().font.now(props.fonts.settings().custom ?? "")}
              </Show>
            </span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
