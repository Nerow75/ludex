import { renderToStaticMarkup } from "react-dom/server";
import { setLang } from "../src/lib/i18n";
import { Page } from "./Page";
import { head } from "./seo";
import type { SiteLang } from "./texts";

export function render(html: string, lang: SiteLang, address?: string): string {
  setLang(lang);
  const page = renderToStaticMarkup(<Page lang={lang} />);
  return html.replace("<!--head-->", () => head(lang, address)).replace("<!--page-->", () => page);
}
