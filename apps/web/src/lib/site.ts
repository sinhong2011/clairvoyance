// What the site says about itself to search engines and link previews. The
// words are in the i18n catalogs (seo.*); this holds what is not translated.
import { getRequestEvent, isServer } from "@solidjs/web";
import { en, type Messages } from "./i18n/en";

export const SITE_NAME = "clairvoyance";

/**
 * The site's public origin, for canonical and Open Graph URLs: VITE_SITE_ORIGIN
 * when set at build time (so a workers.dev address points at the real
 * domain), otherwise the origin the request came in on.
 */
export function siteOrigin(): string {
  const fixed = import.meta.env.VITE_SITE_ORIGIN as string | undefined;
  if (fixed) return fixed.replace(/\/+$/, "");
  if (isServer) {
    const event = getRequestEvent();
    return event ? new URL(event.request.url).origin : "";
  }
  return location.origin;
}

/** Crawlers and preview bots: they get the descriptive title, not their own IP. */
export const isCrawler = (ua: string) =>
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora|pinterest|vkshare|lighthouse|headless|preview/i.test(ua);

export function structuredData(origin: string, m: Messages["seo"] = en.seo, lang = "en") {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: SITE_NAME,
    url: `${origin}/`,
    description: m.description,
    inLanguage: lang,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    featureList: m.features.split(" · "),
    image: `${origin}/og.png`,
  };
}

/**
 * Marks this server render as personal: it shows the visitor's own IP, so no
 * cache (browser, proxy, or the app's service worker) may keep it. The
 * service worker only stores pages it is allowed to.
 */
export function privateResponse() {
  if (!isServer) return;
  const event = getRequestEvent() as { response?: { headers: Headers; committed?: boolean } } | undefined;
  if (event?.response && !event.response.committed) event.response.headers.set("cache-control", "private, no-store");
}
