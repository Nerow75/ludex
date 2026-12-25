import { LINKS, RELEASE } from "./links";
import { TEXTS, type SiteLang } from "./texts";

export type SitePage = "home" | "try";

const SITE_LANGS: readonly SiteLang[] = ["fr", "en"];
const LOCALE: Record<SiteLang, string> = { fr: "fr_FR", en: "en_US" };

const baseOf = (address: string) => address.replace(/\/*$/, "/");
const urlsOf = (base: string, page: SitePage = "home"): Record<SiteLang, string> => {
  const end = page === "try" ? "essai/" : "";
  return { fr: `${base}${end}`, en: `${base}en/${end}` };
};
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const alternates = (urls: Record<SiteLang, string>) => [...SITE_LANGS.map((lang) => [lang, urls[lang]]), ["x-default", urls.en]];

function data(lang: SiteLang, base: string | undefined) {
  const x = TEXTS[lang];
  const url = base && urlsOf(base)[lang];
  const app = {
    "@type": "SoftwareApplication",
    name: "Ludex",
    description: x.description,
    applicationCategory: "GameApplication",
    operatingSystem: "Windows 10, Windows 11",
    softwareVersion: RELEASE.version,
    fileSize: `${RELEASE.megabytes} MB`,
    isAccessibleForFree: true,
    downloadUrl: LINKS.download,
    releaseNotes: LINKS.notes,
    license: LINKS.licence,
    sameAs: LINKS.repo,
    offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
    ...(url ? { url, image: `${base}partage-${lang}.png` } : {}),
  };
  const site = { "@type": "WebSite", name: "Ludex", url: base, inLanguage: SITE_LANGS };
  return { "@context": "https://schema.org", "@graph": base ? [site, app] : [app] };
}

export function head(lang: SiteLang, address: string | undefined, page: SitePage = "home"): string {
  const { title, description } = page === "try" ? TEXTS[lang].demo : TEXTS[lang];
  const { shelf } = TEXTS[lang].hero;
  const base = address && baseOf(address);
  const urls = base && urlsOf(base, page);
  const meta = (key: string, value: string) => `<meta property="og:${key}" content="${escape(value)}" />`;
  return [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}" />`,
    `<meta name="robots" content="max-image-preview:large" />`,
    meta("type", "website"),
    meta("site_name", "Ludex"),
    meta("locale", LOCALE[lang]),
    meta("locale:alternate", LOCALE[lang === "fr" ? "en" : "fr"]),
    meta("title", title),
    meta("description", description),
    ...(urls
      ? [
          `<link rel="canonical" href="${urls[lang]}" />`,
          ...alternates(urls).map(([code, url]) => `<link rel="alternate" hreflang="${code}" href="${url}" />`),
          meta("url", urls[lang]),
          meta("image", `${base}partage-${lang}.png`),
          meta("image:width", "1200"),
          meta("image:height", "630"),
          meta("image:alt", shelf),
          `<meta name="twitter:card" content="summary_large_image" />`,
        ]
      : []),
    ...(page === "home" ? [`<script type="application/ld+json">${JSON.stringify(data(lang, base)).replace(/</g, "\\u003c")}</script>`] : []),
  ].join("\n    ");
}

export const robots = (address: string): string => `User-agent: *\nDisallow: /rpc/\n\nSitemap: ${baseOf(address)}sitemap.xml\n`;

export function sitemap(address: string): string {
  const pages = (["home", "try"] as const).flatMap((page) => {
    const urls = urlsOf(baseOf(address), page);
    const links = alternates(urls).map(([code, url]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${escape(url)}" />`);
    return SITE_LANGS.map((lang) => ["  <url>", `    <loc>${escape(urls[lang])}</loc>`, ...links, "  </url>"].join("\n"));
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...pages,
    "</urlset>",
    "",
  ].join("\n");
}
