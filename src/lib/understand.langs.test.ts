import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Review } from "./api";
import { loadLang, setLang, type Lang } from "./i18n";
import { findGames } from "./understand";
import { fiche, jeu, JOUR } from "../test/jeu";

const NOW = Date.UTC(2026, 11, 24) / 1000;
const annee = (y: number) => Date.UTC(y, 5, 1) / 1000;
const duree = (hours: number) => ({ name: "x", main: hours * 60, plus: null, full: null });
const note = (overall: number): Review => ({ scores: {}, overall, text: null, updated: 0 });
const GO = 1024 ** 3;

const jeux = [
  jeu({ title: "Hades", playtimeMinutes: 6000, lastPlayed: NOW - 30 * JOUR, hltb: duree(23), review: note(90), sizeOnDisk: 15 * GO, details: fiche({ genres: ["Action", "RPG"], tags: ["Roguelike"], moods: ["intense"], releaseDate: annee(2020) }) }),
  jeu({ title: "Dead Cells", hltb: duree(8), sizeOnDisk: 2 * GO, details: fiche({ genres: ["Action"], tags: ["Roguelike"], moods: ["intense"], releaseDate: annee(2018) }) }),
  jeu({ title: "Doom", hltb: duree(5), sizeOnDisk: 1 * GO, details: fiche({ genres: ["Action"], tags: ["FPS"], releaseDate: annee(1993) }) }),
  jeu({ title: "Half-Life", playtimeMinutes: 1200, lastPlayed: NOW - 400 * JOUR, hltb: duree(12), review: note(70), sizeOnDisk: 1 * GO, details: fiche({ genres: ["Action"], tags: ["FPS"], releaseDate: annee(1998) }) }),
  jeu({ title: "Outlast", hltb: duree(6), sizeOnDisk: 12 * GO, details: fiche({ genres: ["Aventure"], tags: ["Horror"], releaseDate: annee(2013) }) }),
  jeu({ title: "Vampyr", hltb: duree(20), sizeOnDisk: 25 * GO, details: fiche({ genres: ["RPG"], tags: ["Horror"], releaseDate: annee(2018) }) }),
  jeu({ title: "Civilization VI", playtimeMinutes: 9000, lastPlayed: NOW - 20 * JOUR, review: note(80), sizeOnDisk: 20 * GO, details: fiche({ genres: ["Stratégie"], releaseDate: annee(2016) }) }),
  jeu({ title: "Frostpunk", hltb: duree(11), sizeOnDisk: 9 * GO, details: fiche({ genres: ["Stratégie"], releaseDate: annee(2018) }) }),
  jeu({ title: "Pentiment", hltb: duree(9), sizeOnDisk: 14 * GO, details: fiche({ genres: ["RPG", "Aventure"], releaseDate: annee(2022) }) }),
];

const REFERENCE = [
  "jeux de moins de 10 heures, sauf les FPS",
  "horreur ou stratégie jamais joué",
  "joué plus de 50 heures",
  "RPG sorti avant 2019",
  "jeux des années 90",
  "noté au moins 8",
  "RPG sans horreur",
  "action, 10 Go max",
  "comme Hades mais court",
  "sauf les FPS et l'horreur",
  "stratégie, sans FPS ni horreur",
];

const PHRASES: Partial<Record<Lang, readonly string[]>> = {
  en: ["games under 10 hours, except FPS", "horror or strategy never played", "played more than 50 hours", "RPG released before 2019", "games from the 90s", "rated at least 8", "RPG without horror", "action, 10 GB or less", "like Hades but short", "everything except FPS and horror", "strategy without FPS or horror"],
  de: ["Spiele unter 10 Stunden, außer FPS", "Horror oder Strategie noch nie gespielt", "mehr als 50 Stunden gespielt", "Rollenspiele vor 2019 erschienen", "Spiele aus den 90er Jahren", "mit mindestens 8 bewertet", "Rollenspiel ohne Horror", "Action, maximal 10 GB", "wie Hades, aber kurz", "außer FPS und Horror", "Strategie ohne FPS oder Horror"],
  es: ["juegos de menos de 10 horas, excepto los FPS", "terror o estrategia que no he jugado", "jugado más de 50 horas", "RPG lanzados antes de 2019", "juegos de los años 90", "con nota de al menos 8", "juegos de rol sin terror", "acción, 10 GB como máximo", "como Hades pero corto", "excepto los FPS y los de terror", "estrategia sin FPS ni terror"],
  "pt-BR": ["jogos com menos de 10 horas, exceto FPS", "terror ou estratégia que nunca joguei", "joguei mais de 50 horas", "RPG lançado antes de 2019", "jogos dos anos 90", "nota mínimo 8", "RPG sem terror", "ação, no máximo 10 GB", "como Hades, mas curto", "exceto FPS e terror", "estratégia sem FPS nem terror"],
  it: ["giochi da meno di 10 ore, tranne gli FPS", "horror o strategia mai giocati", "giocato più di 50 ore", "GDR usciti prima del 2019", "giochi degli anni 90", "voto almeno 8", "giochi di ruolo senza horror", "azione, massimo 10 GB", "come Hades ma breve", "tranne gli FPS e gli horror", "strategia senza FPS né horror"],
  nl: ["spellen van minder dan 10 uur, behalve FPS", "horror of strategie nooit gespeeld", "meer dan 50 uur gespeeld", "RPG uitgebracht voor 2019", "spellen uit de jaren 90", "beoordeeld met minstens 8", "RPG zonder horror", "actie, maximaal 10 GB", "zoals Hades maar kort", "behalve FPS en horror", "strategie zonder FPS of horror"],
  sv: ["spel under 10 timmar, utom FPS", "skräck eller strategi aldrig spelat", "spelat mer än 50 timmar", "rollspel släppta före 2019", "spel från 90-talet", "betyg minst 8", "RPG utan skräck", "action, högst 10 GB", "som Hades men kort", "utom FPS och skräck", "strategi utan FPS eller skräck"],
  pl: ["gry poniżej 10 godzin, oprócz strzelanek", "horror lub strategia, w które nie grałem", "grałem ponad 50 godzin", "RPG wydane przed 2019 rokiem", "gry z lat 90.", "ocena co najmniej 8", "RPG bez horroru", "gra akcji, maksymalnie 10 GB", "jak Hades, ale krótkie", "oprócz strzelanek i horrorów", "strategia bez FPS ani horroru"],
  cs: ["hry do 10 hodin, kromě stříleček", "horor nebo strategie, které jsem nehrál", "odehráno více než 50 hodin", "RPG vydané před rokem 2019", "hry z 90. let", "hodnocení alespoň 8", "RPG bez hororu", "akční, maximálně 10 GB", "jako Hades, ale krátké", "kromě stříleček a hororů", "strategie bez FPS ani hororu"],
  ru: ["игры меньше 10 часов, кроме шутеров", "хоррор или стратегия, в которые не играл", "наиграно больше 50 часов", "РПГ, вышедшие до 2019 года", "игры 90-х годов", "оценка не ниже 8", "ролевые игры без ужасов", "экшен, не больше 10 ГБ", "как Hades, но короткая", "кроме шутеров и хорроров", "стратегия без шутеров и ужасов"],
  uk: ["ігри менше 10 годин, крім шутерів", "горор або стратегія, в які не грав", "награно більше 50 годин", "РПГ, що вийшли до 2019 року", "ігри 90-х років", "оцінка не нижче 8", "рольові ігри без жахів", "екшен, не більше 10 ГБ", "як Hades, але коротка", "крім шутерів і горорів", "стратегія без шутерів та горорів"],
  hu: ["10 óránál rövidebb játékok, FPS nélkül", "horror vagy stratégia, amivel még nem játszottam", "több mint 50 órát játszottam", "2019 előtt megjelent RPG", "játékok a 90-es évekből", "legalább 8 pontos", "szerepjáték horror nélkül", "akció, legfeljebb 10 GB", "olyan, mint a Hades, de rövid", "FPS és horror nélkül", "stratégia, FPS vagy horror nélkül"],
  tr: ["10 saatten kısa oyunlar, FPS hariç", "hiç oynamadığım korku veya strateji", "50 saatten fazla oynadığım", "2019'dan önce çıkan RPG", "90'lar oyunları", "en az 8 puan", "korku olmayan RPG", "aksiyon, en fazla 10 GB", "Hades gibi ama kısa", "FPS ve korku hariç", "strateji, FPS veya korku olmayan"],
  vi: ["game dưới 10 giờ, trừ FPS", "kinh dị hoặc chiến thuật chưa chơi", "đã chơi hơn 50 giờ", "RPG ra mắt trước năm 2019", "game những năm 90", "ít nhất 8 điểm", "nhập vai không có kinh dị", "hành động, tối đa 10 GB", "giống Hades nhưng ngắn", "trừ FPS và kinh dị", "chiến thuật không có FPS hoặc kinh dị"],
  "zh-CN": ["10小时以内的游戏，除了FPS", "没玩过的恐怖或策略游戏", "玩了50小时以上", "2019年之前发售的RPG", "90年代的游戏", "评分8分以上", "没有恐怖的角色扮演", "动作游戏，最多10G", "类似Hades但是短的", "除了FPS和恐怖", "策略游戏，不要FPS也不要恐怖"],
  "zh-TW": ["10小時以內的遊戲，除了FPS", "沒玩過的恐怖或策略遊戲", "玩了50小時以上", "2019年之前發售的RPG", "90年代的遊戲", "評分8分以上", "沒有恐怖的角色扮演", "動作遊戲，最多10G", "類似Hades但是短的", "除了FPS和恐怖以外", "策略遊戲，不要FPS也不要恐怖"],
  ja: ["10時間以内で終わるゲーム、FPS以外", "未プレイのホラーまたはストラテジー", "50時間以上プレイした", "2019年以前に発売されたRPG", "90年代のゲーム", "評価8点以上", "ホラーなしのRPG", "アクション 10GB以下", "Hadesみたいなゲームで短い", "FPSとホラー以外", "ストラテジー、FPSもホラーもなし"],
  ko: ["10시간 이하 게임, FPS 빼고", "안 해본 공포 또는 전략 게임", "50시간 이상 플레이한 게임", "2019년 이전에 출시된 RPG", "90년대 게임", "평점 8점 이상", "공포 없는 RPG", "액션 게임 10GB 이하", "Hades 같은 짧은 게임", "FPS와 공포 빼고", "전략 게임, FPS도 공포도 빼고"],
  th: ["เกมไม่เกิน 10 ชั่วโมง ยกเว้น FPS", "เกมสยองขวัญหรือกลยุทธ์ที่ยังไม่เคยเล่น", "เล่นไปแล้วมากกว่า 50 ชั่วโมง", "RPG ที่ออกก่อนปี 2019", "เกมยุค 90", "คะแนนอย่างน้อย 8", "RPG ที่ไม่มีสยองขวัญ", "แอ็กชัน ไม่เกิน 10 GB", "เหมือน Hades แต่สั้น", "ยกเว้น FPS และสยองขวัญ", "กลยุทธ์ ไม่เอา FPS หรือสยองขวัญ"],
};

function lue(phrase: string) {
  const { intent, games } = findGames(jeux, "all", "recent", phrase);
  return {
    criteres: (intent?.parts ?? []).map((p) => `${p.not ? "sauf " : ""}${p.kind}`).sort(),
    reste: `${intent?.text ?? phrase}${intent?.ignored ?? ""}`,
    jeux: games.map((g) => g.title).sort(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => {
  setLang("fr");
  vi.useRealTimers();
});

describe("les mêmes phrases dans chaque langue", () => {
  it("en français, chaque phrase est comprise en entier", () => {
    expect(REFERENCE.map((phrase) => lue(phrase).jeux)).toEqual([
      ["Dead Cells", "Outlast", "Pentiment"],
      ["Frostpunk", "Outlast", "Vampyr"],
      ["Civilization VI", "Hades"],
      ["Vampyr"],
      ["Doom", "Half-Life"],
      ["Civilization VI", "Hades"],
      ["Hades", "Pentiment"],
      ["Dead Cells", "Doom", "Half-Life"],
      ["Dead Cells"],
      ["Civilization VI", "Dead Cells", "Frostpunk", "Hades", "Pentiment"],
      ["Civilization VI", "Frostpunk"],
    ]);
    for (const phrase of REFERENCE) expect(lue(phrase).reste, phrase).toBe("");
  });

  it.each(Object.entries(PHRASES) as [Lang, readonly string[]][])("en %s", async (code, phrases) => {
    const attendu = REFERENCE.map(lue);
    await loadLang(code);
    setLang(code);
    expect(Object.fromEntries(phrases.map((phrase) => [phrase, lue(phrase)]))).toEqual(Object.fromEntries(phrases.map((phrase, i) => [phrase, attendu[i]])));
  });
});

describe("les tags de Steam dans chaque langue", () => {
  it.each([
    ["de", "Ego-Shooter", "keine Shooter"],
    ["es", "Disparos en primera persona", "nada de disparos"],
    ["ru", "Шутер от первого лица", "без шутеров"],
    ["ja", "一人称シューティング", "シューティング以外"],
    ["ko", "1인칭 슈팅", "슈팅 말고"],
    ["zh-CN", "第一人称射击", "不要射击"],
    ["tr", "Birinci Şahıs Nişancı", "nişancı olmasın"],
  ] as [Lang, string, string][])("en %s : « %s »", async (code, tag, phrase) => {
    await loadLang(code);
    setLang(code);
    const tir = jeu({ title: "Doom", details: fiche({ tags: [tag] }) });
    const autre = jeu({ title: "Hades", details: fiche({ tags: ["Roguelike"] }) });
    expect(findGames([tir, autre], "all", "recent", phrase).games).toEqual([autre]);
  });
});
