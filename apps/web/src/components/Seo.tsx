import { Link, Meta, Title } from "@solidjs/meta";
import { createSignal, onSettled } from "solid-js";
import { locale, t } from "../lib/i18n";
import { isCrawler, SITE_NAME, siteOrigin, structuredData } from "../lib/site";

/**
 * The home page's head. The server renders the descriptive title search
 * engines index, in the request's language; once mounted (and not in a
 * crawler) the tab shows the visitor's IP instead, which is what people keep
 * the tab open for.
 */
export function HomeSeo(props: { ip: string | null }) {
  const origin = siteOrigin();
  const url = `${origin}/`;
  const image = `${origin}/og.png`;
  const [personal, setPersonal] = createSignal(false);
  onSettled(() => {
    setPersonal(!isCrawler(navigator.userAgent));
  });
  const title = () => {
    // Read the IP before anything else: on the server this read is what holds
    // the page until the connection has resolved, so the terminal below boots
    // with it (and prints whoami into the server render).
    const ip = props.ip;
    return personal() && ip ? `${ip} · ${SITE_NAME}` : t().seo.title;
  };

  return (
    <>
      <Title>{title()}</Title>
      <Meta name="robots" content="index, follow, max-image-preview:large" />
      <Link rel="canonical" href={url} />

      <Meta property="og:type" content="website" />
      <Meta property="og:site_name" content={SITE_NAME} />
      <Meta property="og:title" content={t().seo.title} />
      <Meta property="og:description" content={t().seo.short} />
      <Meta property="og:url" content={url} />
      <Meta property="og:locale" content={locale().replace("-", "_")} />
      <Meta property="og:image" content={image} />
      <Meta property="og:image:width" content="1200" />
      <Meta property="og:image:height" content="630" />
      <Meta property="og:image:alt" content={t().seo.ogAlt} />

      <Meta name="twitter:card" content="summary_large_image" />
      <Meta name="twitter:title" content={t().seo.title} />
      <Meta name="twitter:description" content={t().seo.short} />
      <Meta name="twitter:image" content={image} />

      <script type="application/ld+json" innerHTML={JSON.stringify(structuredData(origin, t().seo, locale())).replace(/</g, "\\u003c")} />
    </>
  );
}
