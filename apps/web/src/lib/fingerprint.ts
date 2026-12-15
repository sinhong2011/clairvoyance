// Browser fingerprint: what any script can read without asking, combined
// into one id. The same id on two sites lets them link visits without a
// cookie. Everything is computed here, in the browser; nothing is sent.

import type { Finding } from "./findings";
import { en, type Messages } from "./i18n/en";

type Verdicts = Messages["privacy"]["verdicts"];

export type FingerprintPart = { id: string; label: string; value: string; hash: string };

export type Fingerprint = {
  /** 16 hex digits over every stable part. */
  id: string;
  parts: FingerprintPart[];
  /** The canvas drew differently twice in a row: the browser adds noise. */
  canvasNoise: boolean;
  gpu: string | null;
  fonts: string[];
  fontsTested: number;
  ms: number;
};

/** cyrb53: a small, fast, well-mixed 53-bit string hash. Not cryptographic, and it need not be. */
export function hash53(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** The fingerprint id: two seeded hashes of every part, in a fixed order. */
export function combine(parts: Array<Pick<FingerprintPart, "id" | "value">>): string {
  const text = parts
    .map((p) => `${p.id}=${p.value}`)
    .sort()
    .join("\n");
  return (hash53(text, 1).slice(-8) + hash53(text, 2).slice(-8)).toLowerCase();
}

/**
 * The GPU model out of a WebGL renderer string:
 * "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)" → "Apple M1 Pro",
 * "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3080".
 */
export function shortGpu(renderer: string): string {
  const angle = /^ANGLE \((.*)\)$/.exec(renderer.trim());
  let name = angle ? (angle[1]!.split(", ")[1] ?? angle[1]!) : renderer;
  name = name.replace(/^.*Renderer:\s*/, "").replace(/\s+(Direct3D|OpenGL|Vulkan|Metal).*$/i, "").replace(/\s*\(0x[0-9a-f]+\)/gi, "");
  return name.trim() || renderer;
}

export const formatId = (id: string) => id.match(/.{1,4}/g)?.join(" ") ?? id;

function canvasReading(): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = 240;
  canvas.height = 60;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f60";
  ctx.fillRect(100, 1, 62, 20);
  ctx.fillStyle = "#069";
  ctx.font = "15px 'Arial'";
  ctx.fillText("clairvoyance ✓ 你好 😃 ⌘", 2, 17);
  ctx.fillStyle = "rgba(102, 204, 0, 0.7)";
  ctx.font = "18px 'Times New Roman'";
  ctx.fillText("Cwm fjordbank glyphs vext quiz", 4, 45);
  ctx.globalCompositeOperation = "multiply";
  ctx.beginPath();
  ctx.arc(200, 30, 22, 0, Math.PI * 2);
  ctx.fillStyle = "rgb(255,0,255)";
  ctx.fill();
  return canvas.toDataURL();
}

function webgl(): { vendor: string | null; renderer: string | null; params: string } {
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return { vendor: null, renderer: null, params: "" };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const vendor = debug ? String(gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
    const renderer = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    const params = [
      gl.getParameter(gl.MAX_TEXTURE_SIZE),
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      gl.getParameter(gl.MAX_VERTEX_ATTRIBS),
      gl.getParameter(gl.MAX_VARYING_VECTORS),
      [...(gl.getSupportedExtensions() ?? [])].sort().join(","),
    ].join("|");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { vendor, renderer, params };
  } catch {
    return { vendor: null, renderer: null, params: "" };
  }
}

/** The classic audio reading: an oscillator through a compressor, rendered offline and summed. */
async function audioReading(): Promise<string | null> {
  const Offline = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Offline) return null;
  try {
    const ctx = new Offline(1, 5000, 44100);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 10000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -50;
    comp.knee.value = 40;
    comp.ratio.value = 12;
    comp.attack.value = 0;
    comp.release.value = 0.25;
    osc.connect(comp);
    comp.connect(ctx.destination);
    osc.start(0);
    const buffer = await Promise.race([
      ctx.startRendering(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000)),
    ]);
    if (!buffer) return null;
    const data = buffer.getChannelData(0);
    let sum = 0;
    for (let i = 4500; i < 5000; i++) sum += Math.abs(data[i]!);
    return sum.toFixed(8);
  } catch {
    return null;
  }
}

/** Fonts a site can find by measuring text: a list of common names, platform by platform. */
const FONT_PROBES = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Candara", "Comic Sans MS", "Consolas", "Constantia", "Corbel",
  "Courier New", "Georgia", "Impact", "Lucida Console", "Segoe UI", "Tahoma", "Trebuchet MS", "Verdana",
  "Microsoft YaHei", "Microsoft JhengHei", "MS Gothic", "Meiryo", "SimSun",
  "Helvetica Neue", "Avenir", "Menlo", "Monaco", "Optima", "Futura", "Gill Sans", "Baskerville", "Didot",
  "PingFang TC", "Hiragino Sans", "Apple Color Emoji", "SF Pro", "SF Mono",
  "Ubuntu", "Cantarell", "DejaVu Sans", "Liberation Sans", "Noto Sans", "Noto Sans CJK TC", "Roboto", "Droid Sans",
  "Fira Code", "JetBrains Mono", "Source Code Pro", "Cascadia Code", "Inconsolata", "Hack",
  "Adobe Garamond Pro", "Myriad Pro", "Minion Pro",
];

function detectFonts(): string[] {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [];
  const sample = "mmmmmmmmmmlli10OQ@#ゆ字";
  const base = (generic: string) => {
    ctx.font = `64px ${generic}`;
    return ctx.measureText(sample).width;
  };
  const generics = ["monospace", "serif", "sans-serif"];
  const widths = generics.map(base);
  return FONT_PROBES.filter((name) =>
    generics.some((g, i) => {
      ctx.font = `64px "${name}", ${g}`;
      return ctx.measureText(sample).width !== widths[i];
    }),
  );
}

const media = (q: string) => (matchMedia(q).matches ? "1" : "0");

export async function collectFingerprint(): Promise<Fingerprint> {
  const started = performance.now();
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string; mobile?: boolean } };
  const c1 = canvasReading();
  const c2 = canvasReading();
  const gl = webgl();
  const audio = await audioReading();
  const fonts = detectFonts();
  const intl = Intl.DateTimeFormat().resolvedOptions();

  const raw: Array<[id: string, label: string, value: string | null]> = [
    ["ua", "User agent", nav.userAgent],
    ["platform", "Platform", nav.userAgentData?.platform || nav.platform || null],
    ["lang", "Languages", [...(nav.languages ?? [nav.language])].join(", ")],
    ["tz", "Time zone", `${intl.timeZone} · ${intl.locale}`],
    ["screen", "Screen", `${screen.width}×${screen.height} · ${screen.colorDepth}-bit · ${devicePixelRatio}x`],
    ["hw", "Hardware", `${nav.hardwareConcurrency ?? "?"} cores${nav.deviceMemory ? ` · ≥${nav.deviceMemory} GB` : ""} · ${nav.maxTouchPoints} touch`],
    ["canvas", "Canvas", c1 ? hash53(c1) : null],
    ["gpu", "GPU", gl.renderer ? `${gl.vendor} · ${gl.renderer}` : null],
    ["webgl", "WebGL", gl.params ? hash53(gl.params) : null],
    ["audio", "Audio", audio],
    ["fonts", "Fonts", `${fonts.length}/${FONT_PROBES.length} · ${hash53(fonts.join(","))}`],
    [
      "prefs",
      "Preferences",
      [
        `dark ${media("(prefers-color-scheme: dark)")}`,
        `reduce-motion ${media("(prefers-reduced-motion: reduce)")}`,
        `contrast ${media("(prefers-contrast: more)")}`,
        `p3 ${media("(color-gamut: p3)")}`,
        `hdr ${media("(dynamic-range: high)")}`,
      ].join(" · "),
    ],
    ["flags", "Flags", `cookies ${nav.cookieEnabled ? 1 : 0} · dnt ${nav.doNotTrack ?? "-"} · pdf ${nav.pdfViewerEnabled ? 1 : 0}`],
  ];
  const parts: FingerprintPart[] = raw
    .filter((r): r is [string, string, string] => r[2] != null && r[2] !== "")
    .map(([id, label, value]) => ({ id, label, value, hash: hash53(value).slice(-6) }));

  // A noisy canvas would change the id on every load, so it is left out when noisy.
  const canvasNoise = c1 !== c2;
  const stable = parts.filter((p) => !(canvasNoise && p.id === "canvas"));
  return {
    id: combine(stable),
    parts,
    canvasNoise,
    gpu: gl.renderer,
    fonts,
    fontsTested: FONT_PROBES.length,
    ms: Math.round(performance.now() - started),
  };
}

/** What the readings mean, in the language of `v`. */
export function assessFingerprint(fp: Fingerprint, v: Verdicts = en.privacy.verdicts): Finding[] {
  const out: Finding[] = [{ tone: "info", text: v.fpStable }];
  if (fp.canvasNoise) out.push({ tone: "ok", text: v.fpNoise });
  if (fp.gpu && /\b(apple m\d|nvidia|geforce|radeon|amd|intel|adreno|mali)\b/i.test(fp.gpu)) {
    out.push({ tone: "warn", text: v.fpGpu(shortGpu(fp.gpu)) });
  }
  if (fp.fonts.length >= 12) out.push({ tone: "dim", text: v.fpFonts(fp.fonts.length, fp.fontsTested) });
  return out;
}
