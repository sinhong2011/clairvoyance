import { createSignal, onSettled } from "solid-js";
import { applyFont, DEFAULT_SETTINGS, FALLBACK_STACK, FONT_STORAGE_KEY, fontMap, loadFontFaces, normalizeSettings, type FontSettings } from "./fonts";

/**
 * The terminal font settings, as a signal. Like the colour theme: the
 * pre-paint script already applied the stored choice, the server render shows
 * the defaults, and this reads the stored value back once mounted.
 */
export function createFontSettings() {
  const map = fontMap();
  const [settings, setSignal] = createSignal<FontSettings>(DEFAULT_SETTINGS);
  // Signal writes flush later; this mirror is what code reads straight after writing.
  let chosen: FontSettings = DEFAULT_SETTINGS;

  onSettled(() => {
    try {
      const raw = localStorage.getItem(FONT_STORAGE_KEY);
      if (raw) {
        chosen = normalizeSettings(JSON.parse(raw));
        loadFontFaces(chosen.font);
        setSignal(chosen);
      }
    } catch {
      // Storage blocked or unreadable: keep the defaults.
    }
  });

  const write = (next: FontSettings) => {
    chosen = normalizeSettings(next);
    loadFontFaces(chosen.font);
    try {
      localStorage.setItem(FONT_STORAGE_KEY, JSON.stringify(chosen));
    } catch {
      // Storage blocked: the page still switches.
    }
    setSignal(chosen);
    applyFont(map, FALLBACK_STACK, chosen);
    return chosen;
  };

  return {
    settings,
    /** The settings right now, even before the signal has flushed. */
    chosen: () => chosen,
    set: (patch: Partial<FontSettings>) => write({ ...chosen, ...patch }),
    reset() {
      try {
        localStorage.removeItem(FONT_STORAGE_KEY);
      } catch {
        // Nothing stored.
      }
      chosen = DEFAULT_SETTINGS;
      setSignal(chosen);
      applyFont(map, FALLBACK_STACK, chosen);
      return chosen;
    },
    /** Shows a font without choosing it (the picker's live preview). */
    preview(font: string) {
      loadFontFaces(font);
      applyFont(map, FALLBACK_STACK, { ...chosen, font });
    },
    endPreview() {
      applyFont(map, FALLBACK_STACK, chosen);
    },
  };
}

export type FontStore = ReturnType<typeof createFontSettings>;
