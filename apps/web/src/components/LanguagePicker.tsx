import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, useCommand } from "@ashlar-ui/ui/components/command";
import { CheckIcon } from "@ashlar-ui/ui/icons";
import { For, onSettled, Show } from "solid-js";
import { LOCALE_NAMES, LOCALES, locale, setLocale, t } from "../lib/i18n";

/** Opens on the current language rather than the first row. */
function StartOnCurrent() {
  const cmd = useCommand();
  onSettled(() => {
    const id = requestAnimationFrame(() => cmd.setActive(locale()));
    return () => cancelAnimationFrame(id);
  });
  return null;
}

/** Each language listed in its own words, with its English name to search by. */
export function LanguagePicker(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <CommandDialog open={props.open} onOpenChange={props.onOpenChange} title={t().languages.title} class="bg-popover">
      <CommandInput placeholder={t().languages.placeholder} />
      <StartOnCurrent />
      <CommandList>
        <CommandEmpty>{t().languages.empty}</CommandEmpty>
        <CommandGroup heading={t().languages.title}>
          <For each={LOCALES}>
            {(l) => (
              <CommandItem
                value={l}
                keywords={[LOCALE_NAMES[l].native, LOCALE_NAMES[l].english]}
                onSelect={() => {
                  setLocale(l);
                  props.onOpenChange(false);
                }}
              >
                <span class="w-6 shrink-0 text-center font-medium text-muted-foreground" lang={l}>
                  {LOCALE_NAMES[l].short}
                </span>
                <span class="font-medium" lang={l}>
                  {LOCALE_NAMES[l].native}
                </span>
                <Show when={LOCALE_NAMES[l].native !== LOCALE_NAMES[l].english}>
                  <span class="truncate text-muted-foreground">{LOCALE_NAMES[l].english}</span>
                </Show>
                <span class="ms-auto shrink-0 ps-3 font-mono text-ui-xs text-muted-foreground">{l}</span>
                <span class="w-4 shrink-0">
                  <Show when={locale() === l}>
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
