import { getThemeScript } from "@ashlar-ui/ui/components/theme-toggle";
import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";
import { fontScript } from "./lib/fonts";
import { locale, t } from "./lib/i18n";
import { themeCss, themeScript } from "./lib/themes";

export default function Document(props: ParentProps) {
  return (
    <html lang={locale()} data-accent="green">
      <head>
        <meta charset="utf-8" />
        {/* viewport-fit: draw under the notch and use the safe-area insets; resizes-content: Android shrinks the page for the keyboard. */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <meta name="description" content={t().seo.description} />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f4f2" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b0d0c" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        {/* Before any paint, so the first frame already has the right theme: light/dark first, then the editor theme on top. */}
        <style innerHTML={themeCss()} />
        <script innerHTML={getThemeScript()} />
        <script innerHTML={themeScript()} />
        <script innerHTML={fontScript()} />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
