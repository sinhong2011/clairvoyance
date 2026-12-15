// Which languages the interface speaks and how a request picks one. Pure, so
// the server render and the tests use the same rules.

export const LOCALES = ["en", "zh-Hant", "zh-Hans", "ja", "ko"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** The cookie the server reads; the browser writes it when you switch. */
export const LOCALE_COOKIE = "lang";

/** Each language in its own words, for the switcher. */
export const LOCALE_NAMES: Record<Locale, { native: string; short: string; english: string }> = {
  en: { native: "English", short: "EN", english: "English" },
  "zh-Hant": { native: "繁體中文", short: "繁", english: "Traditional Chinese" },
  "zh-Hans": { native: "简体中文", short: "简", english: "Simplified Chinese" },
  ja: { native: "日本語", short: "日", english: "Japanese" },
  ko: { native: "한국어", short: "한", english: "Korean" },
};

/**
 * A locale for a language tag or a nickname, or null. Chinese splits by
 * script: Taiwan, Hong Kong and Macau write Traditional, the rest Simplified.
 */
export function toLocale(tag: string | null | undefined): Locale | null {
  if (!tag) return null;
  const t = tag.trim().toLowerCase().replace(/_/g, "-");
  if (!t) return null;
  if (t === "en" || t.startsWith("en-")) return "en";
  if (t === "ja" || t.startsWith("ja-") || t === "jp") return "ja";
  if (t === "ko" || t.startsWith("ko-") || t === "kr") return "ko";
  if (t === "zh" || t.startsWith("zh-") || t === "tw" || t === "cn" || t === "hk") {
    if (/hant|-tw|-hk|-mo/.test(t) || t === "tw" || t === "hk") return "zh-Hant";
    return "zh-Hans";
  }
  return null;
}

/** The best match in an Accept-Language header, honouring q-values. */
export function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)?.[1]).find(Boolean);
      return { tag, q: q === undefined ? 1 : Number(q), i };
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { tag } of ranked) {
    const locale = toLocale(tag);
    if (locale) return locale;
  }
  return null;
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/** ?lang= first, then the cookie, then the browser's languages. */
export function negotiate(request: { url: string; headers: Headers }): Locale {
  const query = new URL(request.url).searchParams.get("lang");
  return (
    toLocale(query) ??
    toLocale(readCookie(request.headers.get("cookie"), LOCALE_COOKIE)) ??
    fromAcceptLanguage(request.headers.get("accept-language")) ??
    DEFAULT_LOCALE
  );
}
