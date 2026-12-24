import { renderToStaticMarkup } from "react-dom/server";
import { setLang } from "../src/lib/i18n";
import { Page } from "./Page";
import { LINKS, RELEASE } from "./links";
import { TEXTS, type SiteLang } from "./texts";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function head(lang: SiteLang, address: string | undefined): string {
  const x = TEXTS[lang];
  const base = address?.replace(/\/*$/, "/");
  const urls = base && { fr: base, en: `${base}en/` };
  const app = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Ludex",
    applicationCategory: "GameApplication",
    operatingSystem: "Windows 10, Windows 11",
    softwareVersion: RELEASE.version,
    downloadUrl: LINKS.download,
    license: LINKS.licence,
    inLanguage: lang,
    description: x.description,
    offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
  };
  return [
    `<title>${escape(x.title)}</title>`,
    `<meta name="description" content="${escape(x.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escape(x.title)}" />`,
    `<meta property="og:description" content="${escape(x.description)}" />`,
    ...(urls
      ? [
          `<link rel="canonical" href="${urls[lang]}" />`,
          `<link rel="alternate" hreflang="fr" href="${urls.fr}" />`,
          `<link rel="alternate" hreflang="en" href="${urls.en}" />`,
          `<link rel="alternate" hreflang="x-default" href="${urls.en}" />`,
          `<meta property="og:url" content="${urls[lang]}" />`,
          `<meta property="og:image" content="${base}partage-${lang}.png" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
        ]
      : []),
    `<script type="application/ld+json">${JSON.stringify(app).replace(/</g, "\\u003c")}</script>`,
  ].join("\n    ");
}

export function render(html: string, lang: SiteLang, address?: string): string {
  setLang(lang);
  const page = renderToStaticMarkup(<Page lang={lang} />);
  return html.replace("<!--head-->", () => head(lang, address)).replace("<!--page-->", () => page);
}
