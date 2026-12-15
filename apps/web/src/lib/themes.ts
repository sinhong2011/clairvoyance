// Editor and IDE colour themes. Each variant is twelve source colours taken
// from the theme's own palette (editor background, foreground, accent and its
// terminal ANSI colours); styles.css turns them into the full AshlarUI token
// set, so every component, the terminal and the inspector follow.
//
// A family pairs a light and a dark variant where the theme has both. The
// light/dark/system toggle picks between them; a single-variant family wins
// over the toggle.

export type Palette = {
  /** Editor background. */
  bg: string;
  /** Sidebar / panel background: the canvas around the window. */
  panel: string;
  fg: string;
  /** Secondary text: labels, comments. */
  muted: string;
  accent: string;
  /** Text on an accent fill. Defaults to bg. */
  onAccent?: string;
  selection: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
};

export type Variant = { id: string; name: string; dark: boolean; p: Palette };
export type Family = { id: string; name: string; from: string; variants: Variant[] };

const v = (id: string, name: string, dark: boolean, p: Palette): Variant => ({ id, name, dark, p });

export const DEFAULT_FAMILY = "ashlar";

export const FAMILIES: Family[] = [
  { id: "ashlar", name: "Ashlar", from: "AshlarUI default", variants: [] },
  {
    id: "vscode",
    name: "VS Code",
    from: "Visual Studio Code · Light/Dark Modern",
    variants: [
      v("vscode-light", "Light Modern", false, {
        bg: "#ffffff", panel: "#f8f8f8", fg: "#3b3b3b", muted: "#6e7681", accent: "#005fb8", selection: "#add6ff",
        red: "#cd3131", green: "#107c10", yellow: "#949800", blue: "#0451a5", magenta: "#bc05bc", cyan: "#0598bc",
      }),
      v("vscode-dark", "Dark Modern", true, {
        bg: "#1f1f1f", panel: "#181818", fg: "#cccccc", muted: "#9d9d9d", accent: "#0078d4", onAccent: "#ffffff", selection: "#264f78",
        red: "#f14c4c", green: "#23d18b", yellow: "#f5f543", blue: "#3b8eea", magenta: "#d670d6", cyan: "#29b8db",
      }),
    ],
  },
  {
    id: "github",
    name: "GitHub",
    from: "GitHub · Primer",
    variants: [
      v("github-light", "GitHub Light", false, {
        bg: "#ffffff", panel: "#f6f8fa", fg: "#1f2328", muted: "#59636e", accent: "#0969da", onAccent: "#ffffff", selection: "#b6e3ff",
        red: "#cf222e", green: "#1a7f37", yellow: "#9a6700", blue: "#0969da", magenta: "#8250df", cyan: "#1b7c83",
      }),
      v("github-dark", "GitHub Dark", true, {
        bg: "#0d1117", panel: "#010409", fg: "#e6edf3", muted: "#8b949e", accent: "#4493f8", selection: "#1f4a80",
        red: "#ff7b72", green: "#3fb950", yellow: "#d29922", blue: "#58a6ff", magenta: "#bc8cff", cyan: "#39c5cf",
      }),
    ],
  },
  {
    id: "jetbrains",
    name: "JetBrains",
    from: "IntelliJ / WebStorm · New UI",
    variants: [
      v("jetbrains-light", "Light", false, {
        bg: "#ffffff", panel: "#f7f8fa", fg: "#080808", muted: "#6f737a", accent: "#3574f0", onAccent: "#ffffff", selection: "#a6d2ff",
        red: "#c7222d", green: "#067d17", yellow: "#9e880d", blue: "#0033b3", magenta: "#871094", cyan: "#00627a",
      }),
      v("jetbrains-dark", "Dark", true, {
        bg: "#1e1f22", panel: "#2b2d30", fg: "#bcbec4", muted: "#868a91", accent: "#3574f0", onAccent: "#ffffff", selection: "#214283",
        red: "#f75464", green: "#5fb865", yellow: "#e0bb65", blue: "#56a8f5", magenta: "#c77dbb", cyan: "#2aacb8",
      }),
    ],
  },
  {
    id: "darcula",
    name: "Darcula",
    from: "JetBrains classic",
    variants: [
      v("darcula", "Darcula", true, {
        bg: "#2b2b2b", panel: "#3c3f41", fg: "#a9b7c6", muted: "#8c8c8c", accent: "#4a88c7", onAccent: "#ffffff", selection: "#214283",
        red: "#ff6b68", green: "#a5c25c", yellow: "#ffc66d", blue: "#6897bb", magenta: "#9876aa", cyan: "#299999",
      }),
    ],
  },
  {
    id: "xcode",
    name: "Xcode",
    from: "Xcode · Default",
    variants: [
      v("xcode-light", "Default Light", false, {
        bg: "#ffffff", panel: "#f5f5f7", fg: "#262626", muted: "#6c7986", accent: "#007aff", onAccent: "#ffffff", selection: "#b4d8fd",
        red: "#c41a16", green: "#3e8087", yellow: "#826b28", blue: "#0b4f79", magenta: "#9b2393", cyan: "#0f68a0",
      }),
      v("xcode-dark", "Default Dark", true, {
        bg: "#292a30", panel: "#1f1f24", fg: "#dfdfe0", muted: "#8c96a3", accent: "#0a84ff", onAccent: "#ffffff", selection: "#646f83",
        red: "#ff8170", green: "#84b360", yellow: "#d9c97c", blue: "#4eb0cc", magenta: "#ff7ab2", cyan: "#6bdfff",
      }),
    ],
  },
  {
    id: "one",
    name: "One",
    from: "Atom One · Zed default",
    variants: [
      v("one-light", "One Light", false, {
        bg: "#fafafa", panel: "#eaeaeb", fg: "#383a42", muted: "#696c77", accent: "#4078f2", onAccent: "#ffffff", selection: "#d7dae0",
        red: "#e45649", green: "#50a14f", yellow: "#c18401", blue: "#4078f2", magenta: "#a626a4", cyan: "#0184bc",
      }),
      v("one-dark", "One Dark", true, {
        bg: "#282c34", panel: "#21252b", fg: "#abb2bf", muted: "#7f848e", accent: "#61afef", selection: "#3e4451",
        red: "#e06c75", green: "#98c379", yellow: "#e5c07b", blue: "#61afef", magenta: "#c678dd", cyan: "#56b6c2",
      }),
    ],
  },
  {
    id: "dracula",
    name: "Dracula",
    from: "draculatheme.com",
    variants: [
      v("dracula", "Dracula", true, {
        bg: "#282a36", panel: "#21222c", fg: "#f8f8f2", muted: "#8b95c4", accent: "#bd93f9", selection: "#44475a",
        red: "#ff5555", green: "#50fa7b", yellow: "#f1fa8c", blue: "#bd93f9", magenta: "#ff79c6", cyan: "#8be9fd",
      }),
    ],
  },
  {
    id: "monokai",
    name: "Monokai",
    from: "Sublime / TextMate classic",
    variants: [
      v("monokai", "Monokai", true, {
        bg: "#272822", panel: "#1e1f1c", fg: "#f8f8f2", muted: "#90908a", accent: "#66d9ef", selection: "#49483e",
        red: "#f92672", green: "#a6e22e", yellow: "#e6db74", blue: "#66d9ef", magenta: "#ae81ff", cyan: "#a1efe4",
      }),
    ],
  },
  {
    id: "mariana",
    name: "Mariana",
    from: "Sublime Text 4 default",
    variants: [
      v("mariana", "Mariana", true, {
        bg: "#303841", panel: "#28303a", fg: "#d8dee9", muted: "#a6acb9", accent: "#5fb4b4", selection: "#4e5a65",
        red: "#ec5f66", green: "#99c794", yellow: "#fac863", blue: "#6699cc", magenta: "#c594c5", cyan: "#5fb4b4",
      }),
    ],
  },
  {
    id: "solarized",
    name: "Solarized",
    from: "Ethan Schoonover",
    variants: [
      v("solarized-light", "Solarized Light", false, {
        bg: "#fdf6e3", panel: "#eee8d5", fg: "#586e75", muted: "#6f8288", accent: "#268bd2", onAccent: "#fdf6e3", selection: "#e0d9c3",
        red: "#dc322f", green: "#859900", yellow: "#b58900", blue: "#268bd2", magenta: "#d33682", cyan: "#2aa198",
      }),
      v("solarized-dark", "Solarized Dark", true, {
        bg: "#002b36", panel: "#00212b", fg: "#93a1a1", muted: "#6c8189", accent: "#268bd2", onAccent: "#fdf6e3", selection: "#274642",
        red: "#dc322f", green: "#859900", yellow: "#b58900", blue: "#268bd2", magenta: "#d33682", cyan: "#2aa198",
      }),
    ],
  },
  {
    id: "nord",
    name: "Nord",
    from: "Arctic Ice Studio",
    variants: [
      v("nord", "Nord", true, {
        bg: "#2e3440", panel: "#242933", fg: "#d8dee9", muted: "#8691a8", accent: "#88c0d0", selection: "#434c5e",
        red: "#bf616a", green: "#a3be8c", yellow: "#ebcb8b", blue: "#81a1c1", magenta: "#b48ead", cyan: "#88c0d0",
      }),
    ],
  },
  {
    id: "catppuccin",
    name: "Catppuccin",
    from: "Latte · Mocha",
    variants: [
      v("catppuccin-latte", "Latte", false, {
        bg: "#eff1f5", panel: "#e6e9ef", fg: "#4c4f69", muted: "#6c6f85", accent: "#8839ef", onAccent: "#eff1f5", selection: "#ccd0da",
        red: "#d20f39", green: "#40a02b", yellow: "#df8e1d", blue: "#1e66f5", magenta: "#8839ef", cyan: "#179299",
      }),
      v("catppuccin-mocha", "Mocha", true, {
        bg: "#1e1e2e", panel: "#181825", fg: "#cdd6f4", muted: "#9399b2", accent: "#cba6f7", selection: "#45475a",
        red: "#f38ba8", green: "#a6e3a1", yellow: "#f9e2af", blue: "#89b4fa", magenta: "#cba6f7", cyan: "#94e2d5",
      }),
    ],
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    from: "morhetz · medium contrast",
    variants: [
      v("gruvbox-light", "Gruvbox Light", false, {
        bg: "#fbf1c7", panel: "#f2e5bc", fg: "#3c3836", muted: "#7c6f64", accent: "#af3a03", onAccent: "#fbf1c7", selection: "#d5c4a1",
        red: "#9d0006", green: "#79740e", yellow: "#b57614", blue: "#076678", magenta: "#8f3f71", cyan: "#427b58",
      }),
      v("gruvbox-dark", "Gruvbox Dark", true, {
        bg: "#282828", panel: "#1d2021", fg: "#ebdbb2", muted: "#a89984", accent: "#fe8019", selection: "#504945",
        red: "#fb4934", green: "#b8bb26", yellow: "#fabd2f", blue: "#83a598", magenta: "#d3869b", cyan: "#8ec07c",
      }),
    ],
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    from: "enkia · Day · Night",
    variants: [
      v("tokyo-night-day", "Tokyo Night Day", false, {
        bg: "#e1e2e7", panel: "#d0d5e3", fg: "#3760bf", muted: "#6172b0", accent: "#2e7de9", onAccent: "#ffffff", selection: "#b7c1e3",
        red: "#f52a65", green: "#587539", yellow: "#8c6c3e", blue: "#2e7de9", magenta: "#9854f1", cyan: "#007197",
      }),
      v("tokyo-night", "Tokyo Night", true, {
        bg: "#1a1b26", panel: "#16161e", fg: "#c0caf5", muted: "#737aa2", accent: "#7aa2f7", selection: "#283457",
        red: "#f7768e", green: "#9ece6a", yellow: "#e0af68", blue: "#7aa2f7", magenta: "#bb9af7", cyan: "#7dcfff",
      }),
    ],
  },
  {
    id: "rose-pine",
    name: "Rosé Pine",
    from: "Dawn · Main",
    variants: [
      v("rose-pine-dawn", "Rosé Pine Dawn", false, {
        bg: "#faf4ed", panel: "#f2e9e1", fg: "#575279", muted: "#797593", accent: "#907aa9", onAccent: "#faf4ed", selection: "#dfdad9",
        red: "#b4637a", green: "#286983", yellow: "#ea9d34", blue: "#56949f", magenta: "#907aa9", cyan: "#d7827e",
      }),
      v("rose-pine", "Rosé Pine", true, {
        bg: "#191724", panel: "#1f1d2e", fg: "#e0def4", muted: "#908caa", accent: "#c4a7e7", selection: "#403d52",
        red: "#eb6f92", green: "#3e8fb0", yellow: "#f6c177", blue: "#9ccfd8", magenta: "#c4a7e7", cyan: "#ebbcba",
      }),
    ],
  },
  {
    id: "night-owl",
    name: "Night Owl",
    from: "Sarah Drasner · Light Owl · Night Owl",
    variants: [
      v("light-owl", "Light Owl", false, {
        bg: "#fbfbfb", panel: "#f0f0f0", fg: "#403f53", muted: "#6c7586", accent: "#4876d6", onAccent: "#ffffff", selection: "#e0e0e0",
        red: "#de3d3b", green: "#08916a", yellow: "#c08b00", blue: "#288ed7", magenta: "#d6438a", cyan: "#2aa298",
      }),
      v("night-owl", "Night Owl", true, {
        bg: "#011627", panel: "#01111d", fg: "#d6deeb", muted: "#7f9292", accent: "#82aaff", selection: "#1d3b53",
        red: "#ef5350", green: "#22da6e", yellow: "#ffeb95", blue: "#82aaff", magenta: "#c792ea", cyan: "#7fdbca",
      }),
    ],
  },
  {
    id: "ayu",
    name: "Ayu",
    from: "dempfi · Light · Dark",
    variants: [
      v("ayu-light", "Ayu Light", false, {
        bg: "#fcfcfc", panel: "#f3f4f5", fg: "#5c6166", muted: "#787b80", accent: "#fa8d3e", onAccent: "#3b2a10", selection: "#d1e4f4",
        red: "#e65050", green: "#5f8f00", yellow: "#c78a00", blue: "#399ee6", magenta: "#a37acc", cyan: "#4cbf99",
      }),
      v("ayu-dark", "Ayu Dark", true, {
        bg: "#0d1017", panel: "#0b0e14", fg: "#bfbdb6", muted: "#6c7380", accent: "#e6b450", selection: "#1b3a5b",
        red: "#f07178", green: "#aad94c", yellow: "#e6b450", blue: "#59c2ff", magenta: "#d2a6ff", cyan: "#95e6cb",
      }),
    ],
  },
];

/** Dots that stand for a family: background, text, accent, then green, red, yellow, blue, magenta. */
export function swatch(family: Family): string[] {
  const p = (family.variants.find((x) => x.dark) ?? family.variants[0])?.p;
  // Ashlar is the built-in neutral theme with the green accent this app sets.
  if (!p) return ["#0a0a0a", "#fafafa", "#3fb27f", "#3fb27f", "#e5484d", "#f5a524", "#3b82f6", "#a855f7"];
  return [p.bg, p.fg, p.accent, p.green, p.red, p.yellow, p.blue, p.magenta];
}

export const findFamily = (id: string | null | undefined) => FAMILIES.find((f) => f.id === id);

/** The variant a family shows for a light or dark preference. Undefined for Ashlar (the built-in theme). */
export function pickVariant(family: Family, dark: boolean): Variant | undefined {
  return family.variants.find((x) => x.dark === dark) ?? family.variants[0];
}

/** One CSS rule per variant: the source colours styles.css derives the tokens from. */
export function themeCss(): string {
  const rules: string[] = [];
  for (const family of FAMILIES) {
    for (const { id, p } of family.variants) {
      const vars = [
        ["bg", p.bg], ["panel", p.panel], ["fg", p.fg], ["muted", p.muted], ["accent", p.accent],
        ["on-accent", p.onAccent ?? p.bg], ["selection", p.selection], ["red", p.red], ["green", p.green],
        ["yellow", p.yellow], ["blue", p.blue], ["magenta", p.magenta], ["cyan", p.cyan],
      ];
      rules.push(`html[data-theme="${id}"]{${vars.map(([k, c]) => `--t-${k}:${c}`).join(";")}}`);
    }
  }
  return rules.join("\n");
}

export const THEME_STORAGE_KEY = "editor-theme";
/** Shared with AshlarUI's ThemeToggle and its pre-paint script. */
export const MODE_STORAGE_KEY = "theme";

/** What the pre-paint script needs: per family, the light and dark variant ids. */
export const themeMap = (): Record<string, { light: string | null; dark: string | null }> =>
  Object.fromEntries(
    FAMILIES.filter((f) => f.variants.length).map((f) => [
      f.id,
      { light: f.variants.find((x) => !x.dark)?.id ?? null, dark: f.variants.find((x) => x.dark)?.id ?? null },
    ]),
  );

/**
 * Puts a theme on <html>. Self-contained (no imports, no closures) because its
 * source is also inlined as the pre-paint script, so the first frame already
 * has the chosen theme. With `familyId` it previews that family without
 * storing it.
 */
export function applyEditorTheme(
  map: Record<string, { light: string | null; dark: string | null }>,
  familyId?: string | null,
): void {
  const root = document.documentElement;
  const read = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const family = map[familyId ?? read("editor-theme") ?? ""];
  const mode = read("theme");
  const wantDark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  if (!family) {
    root.removeAttribute("data-theme");
    root.setAttribute("data-accent", "green");
    root.classList.toggle("dark", wantDark);
    root.style.colorScheme = wantDark ? "dark" : "light";
    return;
  }
  const id = wantDark ? (family.dark ?? family.light) : (family.light ?? family.dark);
  const dark = id === family.dark;
  root.setAttribute("data-theme", id ?? "");
  root.removeAttribute("data-accent");
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

/** The pre-paint script: apply now, and again whenever the mode or the OS setting changes. */
export function themeScript(): string {
  const map = JSON.stringify(themeMap());
  return `(function(){var m=${map};var a=${applyEditorTheme.toString()};var r=function(){a(m)};r();matchMedia("(prefers-color-scheme: dark)").addEventListener("change",r);addEventListener("theme-change",r);addEventListener("storage",r);window.__editorTheme={map:m,apply:a}})()`;
}
