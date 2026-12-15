/** 🇹🇼 for "TW". Regional indicator letters, so it needs no lookup table. */
export function flag(country: string | null | undefined): string {
  if (!country || !/^[A-Z]{2}$/.test(country) || country === "XX" || country === "T1") return "";
  return String.fromCodePoint(...[...country].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

/** "Taiwan" for "TW", in English; falls back to the code. */
export function countryName(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Pads a label column so key/value output lines up in a monospace font. */
export const pad = (s: string, width: number) => (s.length >= width ? `${s} ` : s.padEnd(width));
