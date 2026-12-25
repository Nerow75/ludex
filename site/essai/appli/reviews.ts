import type { Criterion, GameReviews, MemberReviews, PlayerReview } from "../../../src/lib/api";
import { DAY, gameId, NOW, type DemoLang } from "./library";

type Words = Record<DemoLang, string>;

interface Written {
  author: string;
  friend: boolean;
  game: string;
  title: string;
  scores: Partial<Record<Criterion, number>>;
  body: Words;
  spoiler?: Words;
  hours: number;
  finished: boolean;
  useful: number;
  ago: number;
}

const WRITTEN: Written[] = [
  {
    author: "Nora", friend: true, game: "1145360", title: "Hades", scores: { story: 90, gameplay: 95, visuals: 90, sound: 95 }, hours: 88, finished: true, useful: 14, ago: 6,
    body: { fr: "Je me dis « une dernière » depuis trois semaines. Même perdre fait avancer l'histoire.", en: "I've been saying \"one last run\" for three weeks. Even losing moves the story on." },
    spoiler: { fr: "On peut caresser le chien. Voilà, c'est dit.", en: "You can pet the dog. There, I said it." },
  },
  {
    author: "Sam", friend: true, game: "427520", title: "Factorio", scores: { gameplay: 100, sound: 70 }, hours: 640, finished: true, useful: 31, ago: 12,
    body: { fr: "J'ai lancé le jeu un vendredi. On est mardi.", en: "I started it on a Friday. It is now Tuesday." },
  },
  {
    author: "Lou", friend: false, game: "1145360", title: "Hades", scores: { story: 85, gameplay: 90, visuals: 95, atmosphere: 90 }, hours: 41, finished: false, useful: 5, ago: 20,
    body: { fr: "Les combats sont nerveux et les dialogues ne se répètent presque jamais.", en: "Fast fights, and the dialogue almost never repeats itself." },
  },
  {
    author: "Nora", friend: true, game: "504230", title: "Celeste", scores: { story: 95, gameplay: 90, sound: 95 }, hours: 26, finished: true, useful: 9, ago: 34,
    body: { fr: "Difficile, mais jamais injuste. Je l'ai fini avec les mains moites et le sourire.", en: "Hard, never unfair. I finished it with sweaty hands and a smile." },
  },
  {
    author: "Milo", friend: false, game: "1332010", title: "Stray", scores: { story: 80, visuals: 95, atmosphere: 100 }, hours: 7, finished: true, useful: 22, ago: 45,
    body: { fr: "Il y a un bouton pour miauler. Je n'ai pas besoin d'autre argument.", en: "There is a button to meow. I need no other argument." },
  },
];

const mean = (values: number[]) => Math.round(values.reduce((total, value) => total + value, 0) / values.length);

export function reviewsOf(lang: DemoLang) {
  const all: PlayerReview[] = WRITTEN.map((one, index) => ({
    id: `review-${index}`, author: one.author, mine: false, friend: one.friend, game: one.title, gameId: gameId(one.game), audience: "everyone",
    overall: mean(Object.values(one.scores)), scores: one.scores, body: one.body[lang], spoiler: one.spoiler?.[lang] ?? null, bodySpoiler: false, hidden: false, removedReason: null,
    lang, minutes: one.hours * 60, finished: one.finished, useful: one.useful, voted: false, updatedAt: NOW - one.ago * DAY,
  }));
  const ofGame = (id: string): GameReviews => {
    const reviews = all.filter((one) => one.gameId === id);
    const criteria = [...new Set(reviews.flatMap((one) => Object.keys(one.scores) as Criterion[]))];
    return {
      count: reviews.length,
      average: reviews.length ? mean(reviews.map((one) => one.overall)) : null,
      scores: Object.fromEntries(criteria.map((criterion) => [criterion, mean(reviews.flatMap((one) => one.scores[criterion] ?? []))])),
      reviews,
    };
  };
  const ofMember = (name: string | null): MemberReviews => ({ common: 0, agreement: null, reviews: name ? all.filter((one) => one.author === name) : [] });
  const vote = (id: string, useful: boolean) => {
    const review = all.find((one) => one.id === id)!;
    if (review.voted !== useful) Object.assign(review, { voted: useful, useful: review.useful + (useful ? 1 : -1) });
    return review;
  };
  return { ofGame, ofMember, ofFriends: () => all.filter((one) => one.friend), vote };
}
