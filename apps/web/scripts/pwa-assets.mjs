// Draws the PWA images from public/favicon.svg with headless Chrome:
//
//   public/icons/icon-{192,512}.png   the icon as it is, rounded corners and all ("any")
//   public/icons/maskable-512.png     full bleed, the eye inside the safe zone ("maskable")
//   public/apple-touch-icon.png       180 px, full bleed (iOS rounds it)
//   public/splash/*.png               iOS launch screens, light and dark, every iPhone and iPad size
//   src/lib/splash.ts                 the <link> list for those, so the page and the files agree
//
// Needs playwright-core and Chrome, which this repo does not install:
//   PLAYWRIGHT=/path/to/a/project/with/playwright-core node scripts/pwa-assets.mjs
//
// Screen sizes come from the Simulator device profiles (points × scale).

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");
const require = createRequire(process.env.PLAYWRIGHT ? join(process.env.PLAYWRIGHT, "package.json") : import.meta.url);
const { chromium } = require("playwright-core");

const THEMES = {
  dark: { bg: "#0b0d0c", fg: "#e8ebe9" },
  light: { bg: "#f4f4f2", fg: "#1b1d1c" },
};

/** Portrait points and scale. iPads launch in either orientation, so they get both. */
const PHONES = [
  [375, 667, 2], // SE 2/3, 8
  [414, 736, 3], // 8 Plus
  [360, 780, 3], // 12/13 mini
  [375, 812, 3], // X, XS, 11 Pro
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
  [390, 844, 3], // 12, 13, 14, 16e, 17e
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [402, 874, 3], // 16 Pro, 17, 17 Pro, 18 Pro
  [420, 912, 3], // Air
  [440, 956, 3], // 16/17/18 Pro Max
];
const TABLETS = [
  [744, 1133, 2], // mini 6, mini A17 Pro
  [768, 1024, 2], // 9.7", mini 5
  [810, 1080, 2], // 10.2"
  [820, 1180, 2], // 10.9", Air 11"
  [834, 1112, 2], // 10.5"
  [834, 1194, 2], // Pro 11" (1st–4th)
  [834, 1210, 2], // Pro 11" M4/M5
  [1024, 1366, 2], // Pro 12.9", Air 13"
  [1032, 1376, 2], // Pro 13" M4/M5
];

const svg = readFileSync(join(web, "public/favicon.svg"), "utf8").trim();
/** The same mark without the rounded corners, the eye scaled by `eye` around the centre. */
const fullBleed = (eye) =>
  svg
    .replace(/<rect [^>]*\/>/, '<rect width="64" height="64" fill="#0b0d0c"/>')
    .replace(/(<path[\s\S]*<\/svg>)/, `<g transform="translate(32 32) scale(${eye}) translate(-32 -32)">$1`)
    .replace(/<\/svg>$/, "</g></svg>");
const dataUrl = (s) => `data:image/svg+xml;base64,${Buffer.from(s).toString("base64")}`;
const font = readFileSync(join(web, "node_modules/@fontsource/maple-mono/files/maple-mono-latin-600-normal.woff2")).toString("base64");

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function shoot(html, width, height, scale, path, transparent = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: transparent });
  await page.close();
}

const iconPage = (src) => `<style>html,body{margin:0;background:transparent}img{display:block;width:100vw;height:100vh}</style><img src="${src}">`;

mkdirSync(join(web, "public/icons"), { recursive: true });
for (const size of [192, 512]) await shoot(iconPage(dataUrl(svg)), size, size, 1, join(web, `public/icons/icon-${size}.png`), true);
// The maskable safe zone is the centre circle of 80%: the eye's tips sit at 34% of the width from the centre, so 0.86 keeps them well inside.
await shoot(iconPage(dataUrl(fullBleed(0.86))), 512, 512, 1, join(web, "public/icons/maskable-512.png"));
await shoot(iconPage(dataUrl(fullBleed(1))), 180, 180, 1, join(web, "public/apple-touch-icon.png"));

const splashPage = (theme, w, h) => {
  const t = THEMES[theme];
  const icon = Math.round(Math.min(w, h) * 0.22);
  return `<style>
@font-face{font-family:Maple;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:600}
html,body{margin:0;height:100%;background:${t.bg}}
body{display:grid;place-items:center}
div{display:flex;flex-direction:column;align-items:center;gap:${Math.round(icon * 0.28)}px}
img{width:${icon}px;height:${icon}px}
p{margin:0;font:600 ${Math.round(icon * 0.24)}px Maple,ui-monospace,monospace;color:${t.fg};letter-spacing:.02em}
</style><div><img src="${dataUrl(svg)}"><p>clairvoyance</p></div>`;
};

rmSync(join(web, "public/splash"), { recursive: true, force: true });
mkdirSync(join(web, "public/splash"));
const links = [];
const screens = [
  ...PHONES.map(([w, h, s]) => ({ w, h, s, orientation: "portrait" })),
  ...TABLETS.flatMap(([w, h, s]) => [
    { w, h, s, orientation: "portrait" },
    { w: h, h: w, s, orientation: "landscape" },
  ]),
];
for (const { w, h, s, orientation } of screens) {
  for (const theme of Object.keys(THEMES)) {
    const file = `${w * s}x${h * s}-${theme}.png`;
    await shoot(splashPage(theme, w, h), w, h, s, join(web, "public/splash", file));
    // device-width/height are the portrait points whatever the orientation.
    const [pw, ph] = orientation === "portrait" ? [w, h] : [h, w];
    links.push({
      href: `/splash/${file}`,
      media: `screen and (device-width: ${pw}px) and (device-height: ${ph}px) and (-webkit-device-pixel-ratio: ${s}) and (orientation: ${orientation}) and (prefers-color-scheme: ${theme})`,
    });
  }
}
await browser.close();

writeFileSync(
  join(web, "src/lib/splash.ts"),
  `// Generated by scripts/pwa-assets.mjs: iOS launch screens, one per screen size,
// orientation and colour scheme. iOS shows the one whose media query matches
// while a Home Screen app starts.

export const SPLASH: ReadonlyArray<{ href: string; media: string }> = ${JSON.stringify(links, null, 2)};
`,
);
console.log(`icons, ${links.length} splash screens`);
