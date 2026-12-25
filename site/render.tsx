import { renderToStaticMarkup } from "react-dom/server";
import { setLang } from "../src/lib/i18n";
import { Page } from "./Page";
import { head, type SitePage } from "./seo";
import type { SiteLang } from "./texts";
import { Try } from "./Try";

export function render(html: string, lang: SiteLang, address?: string, which: SitePage = "home"): string {
  setLang(lang);
  const page = renderToStaticMarkup(which === "home" ? <Page lang={lang} /> : <Try lang={lang} />);
  return html.replace("<!--head-->", () => head(lang, address, which)).replace("<!--page-->", () => page);
}
