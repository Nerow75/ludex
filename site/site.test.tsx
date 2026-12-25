import { describe, expect, it } from "vitest";
import { COUCH, END_SHELF, SHELF } from "./games";
import { LINKS, NEXT_VERSION, RELEASE } from "./links";
import { render } from "./render";
import { ABOUT } from "./essai/appli/about";
import { achievementsOf, library, NOT_INSTALLED } from "./essai/appli/library";
import { journalOf, recapOf, retroOf, sessionsOf, statsOf } from "./essai/appli/past";
import { PIECES, WINDOWS } from "./layout";
import { head, robots, sitemap } from "./seo";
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
    expect(html).toContain(`ersion ${RELEASE.version}`);
  });

  it("ne laisse aucune valeur à remplir dans le texte", () => {
    const visible = html.replace(/ data-started="[^"]*"/, "");
    expect(visible).not.toMatch(/\{[a-z]+\}/);
    for (const text of strings(TEXTS[lang])) expect(fill(text, lang)).not.toMatch(/\{(version|next|size|launchers|more|themes)\}/);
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

describe("référencement", () => {
  it("garde un titre et une description assez courts pour les résultats de recherche", () => {
    for (const lang of LANGS) {
      expect(TEXTS[lang].title.length).toBeLessThanOrEqual(60);
      expect(TEXTS[lang].description.length).toBeLessThanOrEqual(160);
    }
  });

  it("décrit l'appli en données structurées lisibles, sans note inventée", () => {
    for (const lang of LANGS) {
      const json = head(lang, "https://exemple.fr").match(/ld\+json">(.+)<\/script>/)![1];
      const [site, app] = JSON.parse(json)["@graph"];
      expect(site).toMatchObject({ "@type": "WebSite", name: "Ludex", url: "https://exemple.fr/" });
      expect(app).toMatchObject({ "@type": "SoftwareApplication", softwareVersion: RELEASE.version });
      expect(json).not.toContain("aggregateRating");
    }
  });

  it("donne le plan des deux langues aux moteurs de recherche", () => {
    const plan = sitemap("https://exemple.fr");
    expect(all(plan, /<loc>([^<]+)</g)).toEqual(["https://exemple.fr/", "https://exemple.fr/en/", "https://exemple.fr/essai/", "https://exemple.fr/en/essai/"]);
    expect(all(plan, /hreflang="([^"]+)"/g)).toEqual(Array.from({ length: 4 }, () => ["fr", "en", "x-default"]).flat());
    expect(robots("https://exemple.fr/")).toContain("Sitemap: https://exemple.fr/sitemap.xml");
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

  it("range chaque jeu de la démonstration dans la fenêtre de son launcher", () => {
    expect(PIECES).toHaveLength(12);
    for (const { game } of PIECES) expect(WINDOWS.map((w) => w.platform)).toContain(game.platform);
  });

  it("garde les jeux et les fenêtres de la démonstration dans le cadre", () => {
    for (const view of ["wide", "tall"] as const) {
      for (const item of [...PIECES, ...WINDOWS]) {
        expect(item[view].x).toBeGreaterThanOrEqual(0);
        expect(item[view].x + item[view].width).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe.each(LANGS)("page d'essai (%s)", (lang) => {
  const html = render(SHELL, lang, "https://exemple.fr", "try");

  it("a son titre, sa description et son adresse", () => {
    expect(TEXTS[lang].demo.title.length).toBeLessThanOrEqual(60);
    expect(TEXTS[lang].demo.description.length).toBeLessThanOrEqual(160);
    expect(all(html, /<(h1)[ >]/g)).toHaveLength(1);
    expect(html).toContain(`rel="canonical" href="https://exemple.fr/${lang === "fr" ? "" : "en/"}essai/"`);
  });

  it("dit que la bibliothèque est inventée et montre une étape à la fois", () => {
    expect(html.replace(/&#x27;/g, "'")).toContain(TEXTS[lang].demo.note);
    const steps = all(html, /data-mission="([^"]+)"/g);
    expect(steps).toHaveLength(4);
    expect(all(html, /data-step="([^"]+)"/g)).toEqual(steps);
  });

  it("s'ouvre depuis la page d'accueil", () => {
    expect(all(PAGES[lang], /href="(essai\/[^"]*)"/g)).toEqual(["essai/", "essai/", "essai/?couch"]);
  });
});

describe.each(LANGS)("bibliothèque de l'essai (%s)", (lang) => {
  const games = library(lang);
  const sessions = sessionsOf(games);

  it("a une jaquette et un texte pour chaque jeu, sans doublon", () => {
    expect(new Set(games.map((game) => game.id)).size).toBe(games.length);
    for (const game of games) {
      expect(game.coverUrl).toBeTruthy();
      if (!game.emulation) expect(game.details?.description).toBe(ABOUT[game.platformId][lang]);
    }
    for (const id of NOT_INSTALLED) expect(games.map((game) => game.platformId)).not.toContain(id);
  });

  it("n'a ni tiret long ni ponctuation détachée dans ses textes", () => {
    for (const text of Object.values(ABOUT).map((one) => one[lang])) {
      expect(text).not.toMatch(/[\u2013\u2014]/);
      if (lang === "fr") expect(text).not.toMatch(/ [?!:;»%]|« /);
    }
  });

  it("compte autant de succès débloqués que la fiche en annonce", () => {
    for (const game of games.filter((one) => one.achievements)) {
      const list = achievementsOf(game, lang);
      expect(list).toHaveLength(game.achievements!.total);
      expect(list.filter((one) => one.unlocked)).toHaveLength(game.achievements!.unlocked);
    }
  });

  it("raconte la même année dans les statistiques, le récap et le journal", () => {
    const known = new Set(games.map((game) => game.id));
    for (const session of sessions) expect(known).toContain(session.gameId);
    const year = recapOf(sessions, [], "year", 0);
    expect(retroOf(sessions, [], [], 0).months.reduce((total, month) => total + month.secs, 0)).toBe(year.totalSecs);
    expect(year.days.reduce((total, secs) => total + secs, 0)).toBe(year.totalSecs);
    expect(statsOf(sessions, []).months).toHaveLength(12);
    const first = journalOf(sessions, games, () => [], null, null);
    const second = journalOf(sessions, games, () => [], first.next, null);
    expect(second.days[0].date < first.days[first.days.length - 1].date).toBe(true);
  });
});
