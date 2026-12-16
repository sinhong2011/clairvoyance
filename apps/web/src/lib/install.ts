// Installing the site as an app, and opening it from an app shortcut.

export type Platform = "ios" | "mac-safari" | "other";

/** Where install instructions differ. iPadOS reports itself as a Mac with a touch screen. */
export function platformOf(ua: string, touchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "ios";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua)) return "mac-safari";
  return "other";
}

/** Opened from the Home Screen, the dock or the app list, not in a browser tab. */
export function isStandalone(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** Commands an app shortcut may run. Nothing that shares data or takes arguments. */
export const SHORTCUT_COMMANDS = ["speed", "reach", "privacy", "ping", "tls", "headers"] as const;

/**
 * Reads ?run= (an app shortcut) and drops it and ?source= from the address.
 * Opened as an app, the command runs; in a tab, where anyone could have sent
 * the link, it only waits on the command line for Enter.
 */
export function takeShortcut(): { command: string; run: boolean } | null {
  const url = new URL(location.href);
  const asked = url.searchParams.get("run");
  if (!url.searchParams.has("run") && !url.searchParams.has("source")) return null;
  url.searchParams.delete("run");
  url.searchParams.delete("source");
  history.replaceState(history.state, "", url);
  if (!asked || !(SHORTCUT_COMMANDS as readonly string[]).includes(asked)) return null;
  return { command: asked, run: isStandalone() };
}

