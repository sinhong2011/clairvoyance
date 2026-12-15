import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, useCommand } from "@ashlar-ui/ui/components/command";
import { CheckIcon } from "@ashlar-ui/ui/icons";
import { createEffect, For, onSettled, Show } from "solid-js";
import type { Appearance } from "../lib/appearance";
import { t } from "../lib/i18n";
import { FAMILIES, swatch, type Family } from "../lib/themes";

/** Five dots from the theme's palette: background, text, accent, green, red. */
export function Swatches(props: { family: Family; class?: string }) {
  const colors = () => swatch(props.family).slice(0, 5);
  return (
    <span class={`inline-flex shrink-0 -space-x-1 ${props.class ?? ""}`} aria-hidden="true">
      <For each={colors()}>{(c) => <span class="size-3 rounded-full ring-1 ring-border" style={{ background: c }} />}</For>
    </span>
  );
}

const modes = (f: Family) => {
  const m = t().themes;
  return f.variants.length === 0 ? `${m.light} · ${m.dark}` : f.variants.map((v) => (v.dark ? m.dark : m.light)).join(" · ");
};

/** Highlighting a theme previews it, like an editor's theme picker. */
function LivePreview(props: { appearance: Appearance }) {
  const cmd = useCommand();
  let armed = false;
  onSettled(() => {
    // Start on the current theme, after the list has put its own highlight on the first row.
    const id = requestAnimationFrame(() => {
      const current = props.appearance.family();
      cmd.setActive(current);
      document.querySelector(`[data-slot=command-item][data-value="${current}"]`)?.scrollIntoView({ block: "nearest" });
      armed = true;
    });
    return () => cancelAnimationFrame(id);
  });
  createEffect(
    () => cmd.active(),
    (active) => {
      if (armed && active) props.appearance.preview(active);
    },
  );
  return null;
}

export function ThemePicker(props: { open: boolean; onOpenChange: (open: boolean) => void; appearance: Appearance }) {
  return (
    <CommandDialog
      open={props.open}
      onOpenChange={(open) => {
        // Closing without a choice puts the chosen theme back.
        if (!open) props.appearance.endPreview();
        props.onOpenChange(open);
      }}
      title={t().themes.title}
      class="bg-popover"
      commandProps={{ loop: true }}
    >
      <CommandInput placeholder={t().themes.placeholder} />
      <LivePreview appearance={props.appearance} />
      <CommandList class="max-h-[min(26rem,60vh)]">
        <CommandEmpty>{t().themes.empty}</CommandEmpty>
        <CommandGroup heading={t().themes.heading}>
          <For each={FAMILIES}>
            {(family) => (
              <CommandItem
                value={family.id}
                keywords={[family.name, family.from, ...family.variants.map((v) => v.name)]}
                onSelect={() => {
                  props.appearance.setFamily(family.id);
                  props.onOpenChange(false);
                }}
              >
                <Swatches family={family} />
                <span class="font-medium">{family.name}</span>
                <span class="min-w-0 truncate text-muted-foreground">{family.from}</span>
                <span class="ms-auto shrink-0 ps-3 font-mono text-ui-xs text-muted-foreground">{modes(family)}</span>
                <span class="w-4 shrink-0">
                  <Show when={props.appearance.family() === family.id}>
                    <CheckIcon size={14} class="text-foreground" />
                  </Show>
                </span>
              </CommandItem>
            )}
          </For>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
