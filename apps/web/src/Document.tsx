import { getThemeScript } from "@ashlar-ui/ui/components/theme-toggle";
import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";
import { themeCss, themeScript } from "./lib/themes";

export default function Document(props: ParentProps) {
  return (
    <html lang="en" data-accent="green">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content="See your connection the way the network does: IP, network, edge and leaks, in a terminal." />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {/* Before any paint, so the first frame already has the right theme: light/dark first, then the editor theme on top. */}
        <style innerHTML={themeCss()} />
        <script innerHTML={getThemeScript()} />
        <script innerHTML={themeScript()} />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
