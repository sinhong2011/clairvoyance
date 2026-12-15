import { describe, expect, it } from "vite-plus/test";
import { analyze } from "../src/lib/findings";
import { en } from "../src/lib/i18n/en";
import { ja } from "../src/lib/i18n/ja";
import { ko } from "../src/lib/i18n/ko";
import { fromAcceptLanguage, negotiate, readCookie, toLocale } from "../src/lib/i18n/locales";
import { zhHans } from "../src/lib/i18n/zh-Hans";
import { zhHant } from "../src/lib/i18n/zh-Hant";

describe("toLocale", () => {
  it("splits Chinese by script and region", () => {
    expect(toLocale("zh-TW")).toBe("zh-Hant");
    expect(toLocale("zh-HK")).toBe("zh-Hant");
    expect(toLocale("zh-Hant-TW")).toBe("zh-Hant");
    expect(toLocale("zh-CN")).toBe("zh-Hans");
    expect(toLocale("zh-SG")).toBe("zh-Hans");
    expect(toLocale("zh")).toBe("zh-Hans");
    expect(toLocale("zh_Hans")).toBe("zh-Hans");
  });
  it("takes nicknames people type", () => {
    expect(toLocale("jp")).toBe("ja");
    expect(toLocale("kr")).toBe("ko");
    expect(toLocale("tw")).toBe("zh-Hant");
    expect(toLocale("cn")).toBe("zh-Hans");
    expect(toLocale("en-GB")).toBe("en");
  });
  it("refuses what it does not speak", () => {
    expect(toLocale("fr")).toBeNull();
    expect(toLocale("")).toBeNull();
    expect(toLocale(null)).toBeNull();
  });
});

describe("negotiate", () => {
  const req = (url: string, headers: Record<string, string> = {}) => ({ url, headers: new Headers(headers) });
  it("honours q-values and skips languages it lacks", () => {
    expect(fromAcceptLanguage("fr-FR,fr;q=0.9,ja;q=0.8,en;q=0.7")).toBe("ja");
    expect(fromAcceptLanguage("en;q=0.5,ko;q=0.9")).toBe("ko");
    expect(fromAcceptLanguage("zh-TW,zh;q=0.9")).toBe("zh-Hant");
    expect(fromAcceptLanguage("de")).toBeNull();
  });
  it("prefers ?lang=, then the cookie, then Accept-Language", () => {
    const headers = { cookie: "a=1; lang=ko", "accept-language": "ja" };
    expect(negotiate(req("https://x/?lang=zh-Hans", headers))).toBe("zh-Hans");
    expect(negotiate(req("https://x/", headers))).toBe("ko");
    expect(negotiate(req("https://x/", { "accept-language": "ja" }))).toBe("ja");
    expect(negotiate(req("https://x/"))).toBe("en");
    expect(negotiate(req("https://x/?lang=xx", { cookie: "lang=bogus" }))).toBe("en");
  });
  it("reads a cookie by exact name", () => {
    expect(readCookie("xlang=ja; lang=ko", "lang")).toBe("ko");
    expect(readCookie(null, "lang")).toBeNull();
  });
});

type Tree = { [k: string]: unknown };

function shape(obj: Tree, prefix = ""): Array<[string, string]> {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? shape(v as Tree, `${prefix}${k}.`) : [[`${prefix}${k}`, typeof v === "function" ? `fn${v.length}` : typeof v] as [string, string]],
  );
}

const leaves = (obj: Tree, prefix = ""): Array<[string, unknown]> =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? leaves(v as Tree, `${prefix}${k}.`) : [[`${prefix}${k}`, v] as [string, unknown]]));

describe("catalogs", () => {
  const catalogs = { "zh-Hant": zhHant, "zh-Hans": zhHans, ja, ko };
  const reference = new Map(leaves(en));

  for (const [name, catalog] of Object.entries(catalogs)) {
    it(`${name} has every key, with the same arity`, () => {
      expect(shape(catalog as unknown as Tree)).toEqual(shape(en as unknown as Tree));
    });
    it(`${name} keeps the {markers} and leaves nothing empty`, () => {
      for (const [key, value] of leaves(catalog as unknown as Tree)) {
        if (typeof value !== "string") continue;
        expect(value.trim(), key).not.toBe("");
        // Same marked words, in order; a marker's first word is a command or key and stays as is.
        const words = (text: string) => (text.match(/\{[^}]+\}/g) ?? []).map((w) => w.slice(1, -1).split(" ")[0]);
        expect(words(value), key).toEqual(words(String(reference.get(key))));
      }
    });
  }

  it("findings come out in the language asked for", () => {
    const probe = { status: "fail", error: "unreachable" } as const;
    const ok = { status: "ok", trace: { ip: "1.2.3.4", loc: "JP", colo: "NRT", warp: null, http: null, tls: null, ms: 10 } } as const;
    const out = analyze({ connection: null, v4: ok, v6: probe, browser: null }, ja.findings);
    expect(out[0]!.text).toBe(ja.findings.noIpv6);
  });
});
