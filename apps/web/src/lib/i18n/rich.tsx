import type { JSX } from "@solidjs/web";

/** A message with `{word}` markers, the marked words set apart (commands, keys). */
export function rich(text: string, cls = "text-foreground"): JSX.Element {
  return text.split(/\{([^}]+)\}/).map((part, i) => (i % 2 ? <span class={cls}>{part}</span> : part));
}
