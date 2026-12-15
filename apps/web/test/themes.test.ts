import { describe, expect, it } from "vite-plus/test";
import { FAMILIES, findFamily, pickVariant, swatch, themeCss, themeMap, themeScript } from "../src/lib/themes";

const HEX = /^#[0-9a-f]{6}$/i;

describe("theme registry", () => {
  it("has unique family and variant ids", () => {
    const families = FAMILIES.map((f) => f.id);
    const variants = FAMILIES.flatMap((f) => f.variants.map((v) => v.id));
    expect(new Set(families).size).toBe(families.length);
    expect(new Set(variants).size).toBe(variants.length);
  });

  it("gives every family at most one light and one dark variant", () => {
    for (const f of FAMILIES) {
      expect(f.variants.filter((v) => v.dark).length, f.id).toBeLessThanOrEqual(1);
      expect(f.variants.filter((v) => !v.dark).length, f.id).toBeLessThanOrEqual(1);
    }
  });

  it("uses plain hex colours everywhere", () => {
    for (const f of FAMILIES)
      for (const v of f.variants)
        for (const [key, value] of Object.entries(v.p)) expect(value, `${v.id}.${key}`).toMatch(HEX);
  });

  it("writes one CSS rule per variant", () => {
    const css = themeCss();
    for (const f of FAMILIES) for (const v of f.variants) expect(css).toContain(`html[data-theme="${v.id}"]{--t-bg:${v.p.bg}`);
  });

  it("picks the variant for the mode, falling back to the only one", () => {
    expect(pickVariant(findFamily("github")!, true)?.id).toBe("github-dark");
    expect(pickVariant(findFamily("github")!, false)?.id).toBe("github-light");
    expect(pickVariant(findFamily("dracula")!, false)?.id).toBe("dracula");
    expect(themeMap().dracula).toEqual({ light: null, dark: "dracula" });
    expect(themeMap().ashlar).toBeUndefined();
  });

  it("has eight swatch colours for every family, Ashlar included", () => {
    for (const f of FAMILIES) expect(swatch(f), f.id).toHaveLength(8);
  });

  it("inlines a pre-paint script that parses", () => {
    expect(() => new Function(themeScript())).not.toThrow();
  });
});
