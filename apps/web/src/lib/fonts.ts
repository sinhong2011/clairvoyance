// Terminal fonts: a built-in set of programming fonts (self-hosted through
// Fontsource, so nothing loads from a font CDN), the system's own monospace,
// or any font installed on this machine by name. The browser only downloads
// a font file once a font is actually used.

export type MonoFont = {
  id: string;
  name: string;
  /** The CSS family name its @font-face rules declare. */
  family: string;
  by: string;
  /** Has programming ligatures worth turning on. */
  ligatures: boolean;
};

export const FONTS: MonoFont[] = [
  { id: "maple", name: "Maple Mono", family: "'Maple Mono'", by: "subframe7536", ligatures: true },
  { id: "geist", name: "Geist Mono", family: "'Geist Mono Variable'", by: "Vercel", ligatures: false },
  { id: "jetbrains", name: "JetBrains Mono", family: "'JetBrains Mono Variable'", by: "JetBrains", ligatures: true },
  { id: "fira", name: "Fira Code", family: "'Fira Code Variable'", by: "Nikita Prokopov", ligatures: true },
  { id: "cascadia", name: "Cascadia Code", family: "'Cascadia Code Variable'", by: "Microsoft", ligatures: true },
  { id: "monaspace", name: "Monaspace Neon", family: "'Monaspace Neon'", by: "GitHub Next", ligatures: true },
  { id: "iosevka", name: "Iosevka", family: "'Iosevka'", by: "Belleve Invis", ligatures: true },
  { id: "victor", name: "Victor Mono", family: "'Victor Mono Variable'", by: "Rune Bjørnerås", ligatures: true },
  { id: "commit", name: "Commit Mono", family: "'Commit Mono'", by: "Eigil Nikolajsen", ligatures: false },
  { id: "ibm-plex", name: "IBM Plex Mono", family: "'IBM Plex Mono'", by: "IBM", ligatures: false },
  { id: "source-code", name: "Source Code Pro", family: "'Source Code Pro Variable'", by: "Adobe", ligatures: false },
  { id: "martian", name: "Martian Mono", family: "'Martian Mono Variable'", by: "Evil Martians", ligatures: false },
  { id: "system", name: "System mono", family: "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas", by: "your OS", ligatures: false },
];

export const DEFAULT_FONT = "maple";
export const DEFAULT_SIZE = 13;
export const MIN_SIZE = 10;
export const MAX_SIZE = 20;
export const FONT_STORAGE_KEY = "term-font";

/** Behind every choice: system monospace, then CJK faces so 中文 lines up. */
export const FALLBACK_STACK =
  "ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', 'PingFang TC', 'Microsoft JhengHei', 'PingFang SC', monospace";

export type FontSettings = {
  /** A font id, or "custom" for a font installed on this machine. */
  font: string;
  custom?: string;
  size: number;
  ligatures: boolean;
};

export const DEFAULT_SETTINGS: FontSettings = { font: DEFAULT_FONT, size: DEFAULT_SIZE, ligatures: false };

export const findFont = (id: string | null | undefined) => FONTS.find((f) => f.id === id);

/** A family name safe to put in a CSS value: no quotes, braces or semicolons. */
export function cleanFamily(name: string): string {
  return name.replace(/["'\\;{}<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 64);
}

export const clampSize = (n: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(n * 2) / 2));

/** Reads stored settings, falling back field by field. */
export function normalizeSettings(raw: unknown): FontSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<FontSettings>;
  const custom = typeof s.custom === "string" ? cleanFamily(s.custom) : "";
  const font = s.font === "custom" && custom ? "custom" : findFont(s.font) ? s.font! : DEFAULT_FONT;
  return {
    font,
    ...(font === "custom" ? { custom } : {}),
    size: typeof s.size === "number" && Number.isFinite(s.size) ? clampSize(s.size) : DEFAULT_SIZE,
    ligatures: s.ligatures === true,
  };
}

/** What the pre-paint script needs: font id → CSS family. */
export const fontMap = (): Record<string, string> => Object.fromEntries(FONTS.map((f) => [f.id, f.family]));

/**
 * Puts the terminal font on <html> as custom properties. Self-contained (no
 * imports, no closures) because its source is also inlined as the pre-paint
 * script, so the first frame is already set in the chosen font.
 */
export function applyFont(map: Record<string, string>, fallback: string, settings?: unknown): void {
  let s = settings as { font?: string; custom?: string; size?: number; ligatures?: boolean } | undefined;
  if (!s) {
    try {
      s = JSON.parse(localStorage.getItem("term-font") || "{}");
    } catch {
      s = {};
    }
  }
  s = s || {};
  const custom = typeof s.custom === "string" ? s.custom.replace(/["'\\;{}<>]/g, "").trim().slice(0, 64) : "";
  const id = s.font === "custom" && custom ? "custom" : map[s.font || ""] ? s.font! : "maple";
  const family = id === "custom" ? `"${custom}"` : map[id];
  const size = typeof s.size === "number" && s.size >= 10 && s.size <= 20 ? s.size : 13;
  const root = document.documentElement;
  root.style.setProperty("--term-font", `${family}, ${fallback}`);
  root.style.setProperty("--term-size", `${size}px`);
  root.style.setProperty("--term-liga", s.ligatures ? "normal" : "none");
  root.setAttribute("data-font", id);
}

/** The pre-paint script. */
export function fontScript(): string {
  return `(function(){try{(${applyFont.toString()})(${JSON.stringify(fontMap())},${JSON.stringify(FALLBACK_STACK)})}catch(e){}})()`;
}

/**
 * Whether a font is installed here: text set in it measures differently from
 * the generic families it would otherwise fall back to.
 */
export function isFontInstalled(family: string): boolean {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return false;
  const sample = "mmmmmmmmmmlli10OQ@#{}";
  return ["monospace", "serif", "sans-serif"].some((generic) => {
    ctx.font = `72px ${generic}`;
    const base = ctx.measureText(sample).width;
    ctx.font = `72px "${cleanFamily(family)}", ${generic}`;
    return ctx.measureText(sample).width !== base;
  });
}

export function describeSettings(s: FontSettings): string {
  const name = s.font === "custom" ? (s.custom ?? "custom") : (findFont(s.font)?.name ?? s.font);
  return `${name} · ${s.size}px${s.ligatures ? " · ligatures" : ""}`;
}

/** Fonts whose @font-face rules ship with the main stylesheet (or need none). */
const BUNDLED = new Set(["maple", "geist", "system", "custom"]);
let extraFaces: Promise<unknown> | undefined;

/** Loads the @font-face rules for the other built-in fonts, once. Without an id, loads them regardless. */
export function loadFontFaces(font?: string): void {
  if (font && BUNDLED.has(font)) return;
  extraFaces ??= import("../fonts-extra.css").catch(() => {
    extraFaces = undefined;
  });
}
