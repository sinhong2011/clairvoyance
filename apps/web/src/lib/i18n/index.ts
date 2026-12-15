// The interface language. On the server it comes from the request (?lang=,
// the cookie, Accept-Language) and lands in <html lang>; the browser starts
// from that attribute, so hydration renders the same words. Switching updates
// a signal, so the chrome re-renders and new terminal output uses the new
// language, and writes the cookie for the next visit.

import { getRequestEvent, isServer } from "@solidjs/web";
import { createSignal } from "solid-js";
import { en, type Messages } from "./en";
import { ja } from "./ja";
import { ko } from "./ko";
import { DEFAULT_LOCALE, LOCALE_COOKIE, negotiate, toLocale, type Locale } from "./locales";
import { zhHans } from "./zh-Hans";
import { zhHant } from "./zh-Hant";

export { LOCALE_NAMES, LOCALES, toLocale, type Locale } from "./locales";
export type { Messages } from "./en";

const CATALOGS: Record<Locale, Messages> = { en, "zh-Hant": zhHant, "zh-Hans": zhHans, ja, ko };

function serverLocale(): Locale {
  const event = getRequestEvent();
  if (!event) return DEFAULT_LOCALE;
  return (event.locals.locale as Locale | undefined) ?? (event.locals.locale = negotiate(event.request));
}

const initial: Locale = isServer ? DEFAULT_LOCALE : (toLocale(document.documentElement.lang) ?? DEFAULT_LOCALE);
const [clientLocale, setClientLocale] = createSignal<Locale>(initial);
// Signal writes land on the next flush; code that switches and prints straight
// away (a command handler) reads this plain copy instead.
let current: Locale = initial;

/** The active language. Reactive in the browser. */
export function locale(): Locale {
  return isServer ? serverLocale() : clientLocale();
}

/** The messages for the active language. Reactive in the browser. */
export function t(): Messages {
  return CATALOGS[locale()];
}

/** The messages right now, for code that runs straight after a switch. */
export function tNow(): Messages {
  return CATALOGS[isServer ? serverLocale() : current];
}

export function messagesFor(l: Locale): Messages {
  return CATALOGS[l];
}

export function setLocale(next: Locale) {
  current = next;
  setClientLocale(next);
  document.documentElement.lang = next;
  document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * ?lang= picks the language for one render; keep it as the choice, then drop
 * the parameter so the address stays clean.
 */
export function adoptLocaleFromUrl() {
  const url = new URL(location.href);
  const asked = toLocale(url.searchParams.get("lang"));
  if (!asked) return;
  setLocale(asked);
  url.searchParams.delete("lang");
  history.replaceState(history.state, "", url);
}

/** A browser error code (see describeError) or an API error, in the active language. */
export function errorText(code: string | null | undefined, m: Messages = tNow()): string {
  if (!code) return m.errors.unreachable;
  const known: Record<string, string> = {
    unreachable: m.errors.unreachable,
    "timed out": m.errors.timedOut,
    cancelled: m.errors.cancelled,
    "no address in the answer": m.errors.emptyTrace,
    "DNS lookup failed": m.errors.dns,
    "connection refused": m.errors.refused,
    "TLS handshake failed": m.errors.tls,
    "connection reset": m.errors.reset,
    "timed out after 8s": m.errors.timedOut8s,
  };
  return known[code] ?? code;
}
