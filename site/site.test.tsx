import { describe, expect, it } from "vitest";
import { find } from "./find";
import { COUCH, END_SHELF, SHELF } from "./games";
import { LINKS, NEXT_VERSION, RELEASE } from "./links";
import { render } from "./render";
import { fill, TEXTS } from "./texts";

const SHELL = "<html><head><!--head--></head><body><!--page--></body></html>";
const PAGES = { fr: render(SHELL, "fr"), en: render(SHELL, "en") };
const LANGS = ["fr", "en"] as const;

const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : Object.values(value as object).flatMap(strings);
const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((m) => m[1]);

describe("textes du site", () => {
  it("ont autant d'entrées dans les deux langues", () => {
    expect(strings(TEXTS.en)).toHaveLength(strings(TEXTS.fr).length);
  });

  it("n'ont ni texte vide ni tiret long", () => {
    for (const text of LANGS.flatMap((lang) => strings(TEXTS[lang]))) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it("gardent en français la ponctuation double collée à son mot", () => {
    for (const text of strings(TEXTS.fr)) expect(text).not.toMatch(/ [?!:;»%]|« /);
  });

  it("disent tous les deux que l'installeur n'est pas signé", () => {
    expect(TEXTS.fr.install.text).toContain("n'est pas signé");
    expect(TEXTS.en.install.text).toContain("isn't signed");
  });
});

describe.each(LANGS)("page du site (%s)", (lang) => {
  const html = PAGES[lang];

  it("a un seul titre principal et une description", () => {
    expect(all(html, /<(h1)[ >]/g)).toHaveLength(1);
    expect(html).toContain('<meta name="description"');
  });

  it("n'a que des ancres qui existent", () => {
    const ids = all(html, / id="([^"]+)"/g);
    for (const anchor of all(html, /href="#([^"]+)"/g)) expect(ids).toContain(anchor);
  });

  it("décrit chaque capture dans sa langue", () => {
    const captures = html.match(/<img[^>]+img\/(?:app|share|themes)\/[^>]+>/g) ?? [];
    expect(captures.length).toBeGreaterThan(0);
    for (const img of captures) {
      expect(img).toMatch(new RegExp(`img/(app|share|themes)/${lang}/`));
      expect(img).toMatch(/alt="[^"]+"/);
    }
  });

  it("dit quelle version le bouton télécharge tant que la suivante n'est pas sortie", () => {
    expect(html.includes('class="pending"')).toBe(NEXT_VERSION !== null);
  });

  it("télécharge l'installeur de la version annoncée", () => {
    expect(LINKS.download).toMatch(new RegExp(`/v${RELEASE.tag}/Ludex_${RELEASE.tag}_x64-setup\\.exe$`));
    expect(RELEASE.tag).toBe(`${RELEASE.version}.0`);
    expect(html).toContain(`Ludex ${RELEASE.version}`);
  });

  it("ne laisse aucune valeur à remplir dans le texte", () => {
    const visible = html.replace(/ data-started="[^"]*"/, "");
    expect(visible).not.toMatch(/\{[a-z]+\}/);
    for (const text of strings(TEXTS[lang])) expect(fill(text, lang)).not.toMatch(/\{(version|next|count|size)\}/);
  });

  it("mène aux règles de l'espace en ligne", () => {
    expect(html).toContain(`href="${LINKS.online[lang]}"`);
  });

  it("ne charge rien depuis un autre site", () => {
    expect(html).not.toMatch(/ src="https?:/);
    const known = [...Object.values(LINKS).filter((l) => typeof l === "string"), LINKS.privacy[lang]];
    for (const link of all(html, /href="(https?:[^"]+)"/g)) expect(known).toContain(link);
  });
});

describe("adresse du site", () => {
  it("n'ajoute aucune adresse tant qu'elle n'est pas choisie", () => {
    expect(PAGES.fr).not.toContain("canonical");
  });

  it("relie les deux langues entre elles une fois connue", () => {
    const html = render(SHELL, "en", "https://exemple.fr/ludex");
    expect(html).toContain('<link rel="canonical" href="https://exemple.fr/ludex/en/" />');
    expect(html).toContain('hreflang="fr" href="https://exemple.fr/ludex/"');
  });
});

describe("bibliothèque d'exemple", () => {
  it("a tous les jeux des étagères et du mode canapé", () => {
    for (const game of [...SHELF.left, ...SHELF.right, ...END_SHELF, ...COUCH]) expect(game?.title).toBeTruthy();
  });

  it("retrouve un jeu mal tapé avec la recherche de l'appli", () => {
    expect(find("rocet")[0].title).toBe("Rocket League");
    expect(find("gta5")[0].title).toBe("Grand Theft Auto V");
    expect(find("witcer")[0].title).toBe("The Witcher 3: Wild Hunt");
    expect(find("rdr2")[0].title).toBe("Red Dead Redemption 2");
    expect(find("supergiant")[0].title).toBe("Hades");
    expect(find(" ")).toEqual([]);
    expect(find("zzzz")).toEqual([]);
  });
});
