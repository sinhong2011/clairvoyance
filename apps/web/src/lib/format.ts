/** 🇹🇼 for "TW". Regional indicator letters, so it needs no lookup table. */
export function flag(country: string | null | undefined): string {
  if (!country || !/^[A-Z]{2}$/.test(country) || country === "XX" || country === "T1") return "";
  return String.fromCodePoint(...[...country].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

/** "Taiwan" for "TW", in the given language; falls back to the code. */
export function countryName(code: string | null | undefined, locale = "en"): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([locale, "en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Pads a label column so key/value output lines up in a monospace font. */
export const pad = (s: string, width: number) => (s.length >= width ? `${s} ` : s.padEnd(width));

/** 25.6 Mbps, 940 kbps, 1.2 Gbps. */
export function formatBps(bps: number): string {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(1)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  return `${Math.round(bps / 1e3)} kbps`;
}

const BARS = "▁▂▃▄▅▆▇█";

/** A one-line bar chart; null values (lost samples) print as ×. */
export function sparkline(values: ReadonlyArray<number | null>): string {
  const seen = values.filter((v): v is number => v !== null);
  if (!seen.length) return values.map(() => "×").join("");
  const lo = Math.min(...seen);
  const hi = Math.max(...seen);
  return values
    .map((v) => (v === null ? "×" : BARS[hi === lo ? 0 : Math.min(7, Math.floor(((v - lo) / (hi - lo)) * 8))]))
    .join("");
}

export type PingStats = { sent: number; received: number; min: number; avg: number; max: number; jitter: number; loss: number };

/** min/avg/max, jitter as the mean change between consecutive replies (RFC 3550 style), loss in %. */
export function pingStats(values: ReadonlyArray<number | null>): PingStats | null {
  const got = values.filter((v): v is number => v !== null);
  if (!got.length) return null;
  let diff = 0;
  for (let i = 1; i < got.length; i++) diff += Math.abs(got[i]! - got[i - 1]!);
  return {
    sent: values.length,
    received: got.length,
    min: Math.min(...got),
    avg: got.reduce((a, b) => a + b, 0) / got.length,
    max: Math.max(...got),
    jitter: got.length > 1 ? diff / (got.length - 1) : 0,
    loss: ((values.length - got.length) / values.length) * 100,
  };
}

/** 142 MB, 980 kB. Decimal units, as network speeds are. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} kB`;
}
