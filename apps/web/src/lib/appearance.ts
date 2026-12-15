import { createSignal, onSettled } from "solid-js";
import { applyEditorTheme, DEFAULT_FAMILY, findFamily, THEME_STORAGE_KEY, themeMap } from "./themes";

/**
 * The chosen editor theme, as a signal. The pre-paint script already put it on
 * <html>; this reads it back once mounted (the server render always says
 * "ashlar", so hydration matches) and writes changes through the same
 * applyEditorTheme the script uses.
 */
export function createAppearance() {
  const map = themeMap();
  const [family, setFamilySignal] = createSignal(DEFAULT_FAMILY);
  // Solid 2 applies signal writes on the next flush, so the chosen id also
  // lives here for code that reads it straight after choosing.
  let chosen = DEFAULT_FAMILY;

  onSettled(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      // Storage blocked: stay on the default.
    }
    if (stored && findFamily(stored)) {
      chosen = stored;
      setFamilySignal(stored);
    }
  });

  return {
    family,
    /** The chosen id right now, even before the signal has flushed. */
    chosen: () => chosen,
    current: () => findFamily(family()) ?? findFamily(DEFAULT_FAMILY)!,
    setFamily(id: string) {
      if (!findFamily(id)) return;
      try {
        if (id === DEFAULT_FAMILY) localStorage.removeItem(THEME_STORAGE_KEY);
        else localStorage.setItem(THEME_STORAGE_KEY, id);
      } catch {
        // Storage blocked: the page still switches.
      }
      chosen = id;
      setFamilySignal(id);
      applyEditorTheme(map, id);
    },
    /** Shows a theme without choosing it (the picker's live preview). */
    preview(id: string) {
      applyEditorTheme(map, id);
    },
    /** Back to the chosen theme. */
    endPreview() {
      applyEditorTheme(map, chosen);
    },
  };
}

export type Appearance = ReturnType<typeof createAppearance>;
