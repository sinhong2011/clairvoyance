import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { LOCALES } from "../src/lib/i18n/locales";
import { platformOf, SHORTCUT_COMMANDS } from "../src/lib/install";
import { SPLASH } from "../src/lib/splash";

const pub = join(import.meta.dirname, "../public");

describe("install instructions", () => {
  it("knows iPhone, iPad (which says it is a Mac) and Safari on a Mac", () => {
    expect(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile Safari/604.1")).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15", 5)).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15")).toBe("mac-safari");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBe("other");
    expect(platformOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0")).toBe("other");
  });
  it("lets shortcuts run only commands that share nothing and take no arguments", () => {
    for (const c of ["share", "unshare", "check", "whois", "copy", "theme", "lang", "font", "clear"]) {
      expect(SHORTCUT_COMMANDS as readonly string[]).not.toContain(c);
    }
  });
});

describe("offline page", () => {
  const html = readFileSync(join(pub, "offline.html"), "utf8");
  const strings = JSON.parse(/const STRINGS = (\{.*\});/.exec(html)![1]!) as Record<string, Record<string, string>>;
  it("speaks every language the app does", () => {
    expect(Object.keys(strings).sort()).toEqual([...LOCALES].sort());
    for (const s of Object.values(strings)) expect(Object.keys(s).sort()).toEqual(["auto", "body", "retry", "title"]);
  });
  it("loads nothing it would need the network for", () => {
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet/);
  });
});

describe("launch screens", () => {
  it("has a file for every link, light and dark", () => {
    for (const s of SPLASH) expect(existsSync(join(pub, s.href)), s.href).toBe(true);
    expect(SPLASH.filter((s) => s.media.includes("dark")).length).toBe(SPLASH.length / 2);
  });
  it("covers the current iPhones", () => {
    // 18 Pro, 18 Pro Max, Air, 17
    for (const [w, h] of [[402, 874], [440, 956], [420, 912], [390, 844]]) {
      expect(SPLASH.some((s) => s.media.includes(`device-width: ${w}px) and (device-height: ${h}px`))).toBe(true);
    }
  });
});

describe("service worker config", () => {
  const config = readFileSync(join(import.meta.dirname, "../vite.config.ts"), "utf8");
  it("never answers the home page from a cache, and keeps fonts out of the install", () => {
    expect(config).toContain('offlineFallback: "/offline.html"');
    expect(config).toContain("networkTimeoutSeconds: 0");
    expect(config).toMatch(/excludePrecache: \[.*woff2/);
  });
});
