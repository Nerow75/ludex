import type { DiscoverFind, Mood } from "../../../src/lib/api";
import IDEAS from "./ideas.json";
import type { DemoLang } from "./library";

const IMAGES = import.meta.glob<string>("../img/discover/*.webp", { eager: true, query: "?url", import: "default" });

export const ideasOf = (lang: DemoLang): DiscoverFind[] =>
  IDEAS.map((idea) => ({
    appid: idea.appid,
    title: idea.title,
    details: {
      genres: idea.tags[lang].slice(0, 3),
      tags: idea.tags[lang],
      moods: idea.moods as Mood[],
      controller: "full",
      developers: [idea.studio],
      publishers: [idea.studio],
      releaseDate: idea.released,
      description: idea.about[lang],
      wiki: null,
    },
    reviews: { count: idea.count, positive: idea.positive },
    price: { currency: "EUR", initial: idea.price, final: idea.price, discount: 0 },
    imageUrl: IMAGES[`../img/discover/${idea.appid}.webp`],
    heroUrl: IMAGES[`../img/discover/${idea.appid}-hero.webp`],
    wished: false,
  }));

const TAGS: [fr: string, en: string, ids: string[]][] = [
  ["Roguelike", "Roguelike", ["1145360", "646570"]],
  ["Mythologie", "Mythology", ["1145360", "812140"]],
  ["Metroidvania", "Metroidvania", ["367520"]],
  ["Difficile", "Difficult", ["367520", "504230", "268910", "1245620", "374320", "814380"]],
  ["Plateforme", "Platformer", ["504230", "367520", "268910"]],
  ["Bac à sable", "Sandbox", ["105600", "526870", "427520", "255710", "294100"]],
  ["Artisanat", "Crafting", ["105600", "413150", "526870", "427520"]],
  ["Automatisation", "Automation", ["427520", "526870"]],
  ["Pixel art", "Pixel art", ["105600", "413150", "504230", "391540"]],
  ["Détente", "Relaxing", ["413150", "227300", "255710"]],
  ["Cartes", "Cards", ["646570"]],
  ["Mystère", "Mystery", ["620", "753640", "1332010"]],
  ["Exploration", "Exploration", ["753640", "367520", "1245620", "489830", "105600"]],
  ["Belle histoire", "Great story", ["292030", "1174180", "1086940", "1091500", "632470", "391540", "504230"]],
  ["Coopération", "Co-op", ["1426210", "728880", "548430", "1086940", "105600"]],
];

export const tagsOf = (id: string, lang: DemoLang) => TAGS.filter(([, , ids]) => ids.includes(id)).map(([fr, en]) => (lang === "fr" ? fr : en));
