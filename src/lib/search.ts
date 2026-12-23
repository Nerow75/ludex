import type { Game } from "./api";
import { t } from "./i18n";
import { memo } from "./memo";

/*
 * Recherche tolérante. Rang d'un jeu pour une recherche, du meilleur au moins bon :
 *   0 préfixe du titre (« rocket », « the witcher » ou « witcher »)
 *   1 initiales, chiffres compris (« cod », « gta », « fm20 », « rdr2 », « sc2 »)
 *   2 début d'un mot du titre (« league »)
 *   3 sous-chaîne, ou chaque mot de la recherche au début d'un mot du titre (« manager football »)
 *   4 une faute de frappe, 5 deux fautes (« rocet », « footbal manger ») : jamais sous 4 lettres,
 *     première lettre juste, nombres jamais changés
 *   6 studio, éditeur, genre ou tag Steam dont un mot commence par la recherche (un genre par son
 *     nom français, qui l'identifie, ou par son nom dans la langue de l'interface : « racing »)
 * Les alias choisis par l'utilisateur (« cod » pour Call of Duty) sont classés comme le titre ;
 * un alias tapé en entier passe devant tout (`RANK_ALIAS`).
 * Accents, casse, ®/™, apostrophes et ponctuation ignorés. Fonctions pures ; seule dépendance, les
 * noms des genres dans la langue actuelle (`i18n.ts`).
 */

export const RANK_META = 6;
/** Alias choisi par l'utilisateur tapé en entier : avant tous les autres rangs. */
export const RANK_ALIAS = -1;

const ARTICLES = new Set(["the", "a", "an", "le", "la", "les", "l"]);
const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };
const isDigit = (c: string) => c >= "0" && c <= "9";

/** Texte sans accents, casse, ®/™ ni ponctuation ; lettres et chiffres séparés (« cs2 » → « cs 2 »). */
function fold(s: string, camel = false): string[] {
  let t = s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[®™©]/g, "").replace(/['’`´]/g, "").replace(/&/g, " and ");
  // « StarCraft » → « Star Craft » pour les initiales seulement (« sc2 »).
  if (camel) t = t.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2");
  return t
    .toLowerCase()
    .replace(/(\p{L})(\p{N})|(\p{N})(\p{L})/gu, (_, a, b, c, d) => (a ? `${a} ${b}` : `${c} ${d}`))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export const titleWords = (title: string): string[] => fold(title);

interface Prepared {
  words: string[];
  joined: string;
  compact: string;
  /** Sans article de tête (« The Witcher 3 » → « witcher 3 »), sinon `joined`. */
  bare: string;
  bareCompact: string;
  letters: number;
  /** Mots pour les initiales (« StarCraft II » → star, craft, ii). */
  acronym: string[];
}

function prepare(s: string, camel = false): Prepared {
  const words = fold(s);
  const joined = words.join(" ");
  const bare = words.length > 1 && ARTICLES.has(words[0]) ? words.slice(1).join(" ") : joined;
  const compact = words.join("");
  return { words, joined, compact, bare, bareCompact: bare.replace(/ /g, ""), letters: compact.replace(/\d/g, "").length, acronym: camel ? fold(s, true) : words };
}

// Titres déjà préparés : la recherche relit les mêmes à chaque touche.
const prepareTitle = memo((title) => prepare(title, true));
const paddedWords = memo((text) => ` ${fold(text).join(" ")}`);

/** Valeur d'un mot nombre (« 2020 », « ii » hors premier mot), `null` sinon. */
function numberOf(word: string, index: number): string | null {
  if (isDigit(word[0])) return word;
  return index > 0 ? (ROMAN[word] ?? null) : null;
}

/**
 * La recherche (sans espaces) suit les initiales des mots à partir de `i` : une lettre par mot,
 * un nombre du titre pris en entier ou par sa fin (« 20 » pour « 2020 », deux chiffres au moins).
 */
function followsInitials(words: string[], i: number, q: string, j: number): boolean {
  if (j === q.length) return true;
  if (i === words.length) return false;
  const w = words[i];
  const num = numberOf(w, i);
  if (num !== null && isDigit(q[j])) {
    let k = j;
    while (k < q.length && isDigit(q[k])) k++;
    const run = q.slice(j, k);
    const fits = run === num || (run.length >= 2 && num.length > run.length && num.endsWith(run));
    return fits && followsInitials(words, i + 1, q, k);
  }
  // Un nombre écrit en chiffres ne se saute pas et ne donne pas de lettre.
  if (isDigit(w[0])) return false;
  return w[0] === q[j] && followsInitials(words, i + 1, q, j + 1);
}

function initialsMatch(t: Prepared, q: Prepared): boolean {
  if (q.compact.length < 2) return false;
  const w = t.acronym;
  if (followsInitials(w, 0, q.compact, 0)) return true;
  return w.length > 1 && ARTICLES.has(w[0]) && followsInitials(w, 1, q.compact, 0);
}

const rows: [number[], number[], number[]] = [[0], [0], [0]];

/**
 * Distance d'édition (transpositions comprises) entre `a` et le début le plus proche de `b`
 * d'au moins `minLen` lettres (ou `b` entier s'il est plus court).
 */
export function prefixDistance(a: string, b: string, minLen = 0): number {
  const m = a.length;
  const n = b.length;
  while (rows[0].length <= n) rows.forEach((row) => row.push(0));
  let [before, above, row] = rows;
  for (let j = 0; j <= n; j++) row[j] = j;
  for (let i = 1; i <= m; i++) {
    [before, above, row] = [above, row, before];
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const same = a.charCodeAt(i - 1) === b.charCodeAt(j - 1);
      let v = Math.min(above[j] + 1, row[j - 1] + 1, above[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, before[j - 2] + 1);
      row[j] = v;
    }
  }
  let best = Infinity;
  for (let j = Math.min(minLen, n); j <= n; j++) best = Math.min(best, row[j]);
  return best;
}

/**
 * Début du mot comparé : au moins aussi long que la recherche jusqu'à 5 lettres (« star » ne
 * trouve pas « Strike » par une lettre en trop), une lettre de moins au-delà (« rockket »).
 */
const minPrefix = (len: number) => (len < 6 ? len : len - 1);

/** Fautes tolérées : aucune sous 4 lettres, une jusqu'à 6, deux au-delà. */
export const maxTypos = (len: number) => (len < 4 ? 0 : len < 7 ? 1 : 2);

/** Un mot sans chiffre de la recherche contre un mot du titre : fautes ou `null` si trop loin. */
function wordTypos(token: string, word: string): number | null {
  if (word.startsWith(token)) return 0;
  const max = maxTypos(token.length);
  if (max === 0 || word[0] !== token[0] || isDigit(word[0])) return null;
  const d = prefixDistance(token, word, minPrefix(token.length));
  return d <= max ? d : null;
}

/** Fautes de frappe : nombre de fautes (1 ou 2), `null` si trop loin ou non permis. */
function typoMatch(t: Prepared, q: Prepared): number | null {
  const { letters } = q;
  if (letters < 4) return null;
  let best: number | null = null;
  // Le titre tapé d'un bloc, espaces ignorés (« rocketleage »), seulement sans chiffre.
  if (letters === q.compact.length) {
    for (const target of t.bareCompact === t.compact ? [t.compact] : [t.compact, t.bareCompact]) {
      if (target[0] !== q.compact[0]) continue;
      const d = prefixDistance(q.compact, target, minPrefix(q.compact.length));
      if (d > 0 && d <= maxTypos(q.compact.length)) best = best === null ? d : Math.min(best, d);
    }
  }
  // Mot par mot : chaque mot de la recherche trouve un mot du titre ; nombres à l'identique.
  let total = 0;
  let ok = true;
  for (const tok of q.words) {
    if (isDigit(tok[0])) {
      if (!t.words.some((w, i) => numberOf(w, i) === tok)) ok = false;
    } else {
      let least: number | null = null;
      for (const w of t.words) {
        const d = wordTypos(tok, w);
        if (d !== null && (least === null || d < least)) least = d;
      }
      if (least === null) ok = false;
      else total += least;
    }
    if (!ok) break;
  }
  if (ok && total > 0 && total <= maxTypos(letters)) best = best === null ? total : Math.min(best, total);
  return best;
}

/** Rang du titre pour une recherche déjà préparée (voir l'en-tête), `null` si rien ne correspond. */
function rankTitle(t: Prepared, q: Prepared): number | null {
  if (!q.compact) return null;
  if (t.joined.startsWith(q.joined) || t.bare.startsWith(q.joined) || t.compact.startsWith(q.compact)) return 0;
  if (initialsMatch(t, q)) return 1;
  if (` ${t.joined}`.includes(` ${q.joined}`)) return 2;
  if (t.compact.includes(q.compact) || q.words.every((tok) => t.words.some((w) => w.startsWith(tok)))) return 3;
  const typos = typoMatch(t, q);
  return typos === null ? null : 3 + typos;
}

/** Nom affiché d'un genre de Ludex dans la langue actuelle (« Racing » pour « Course »), `null` s'il est inconnu. */
function shownGenre(name: string): string | null {
  return Object.prototype.hasOwnProperty.call(t.common.genre, name) ? t.common.genre[name] : null;
}

/**
 * Un studio, un éditeur, un genre ou un tag dont un mot commence par la recherche (« ubisoft »,
 * « coop », « rpg ») ; un genre par son nom français ou par son nom affiché (« racing », « strategy »).
 */
function metaMatch(game: Game, q: Prepared): boolean {
  const d = game.details;
  if (!d || !q.joined) return false;
  const wanted = ` ${q.joined}`;
  const has = (text: string) => paddedWords(text).includes(wanted);
  return (
    d.developers.some(has) ||
    d.publishers.some(has) ||
    d.genres.some((g) => has(g) || has(shownGenre(g) ?? g)) ||
    d.tags.some(has)
  );
}

export type Query = Prepared;

/** Recherche préparée une fois pour toute la liste. */
export const prepareQuery = (query: string): Query => prepare(query);

/** Rang d'un titre seul pour une recherche (0 à 5), `null` si rien ne correspond. */
export const titleRank = (title: string, query: string | Query): number | null =>
  rankTitle(prepareTitle(title), typeof query === "string" ? prepare(query) : query);

/**
 * Rang d'un jeu (0 à 5 par le titre ou un alias choisi par l'utilisateur, `RANK_ALIAS` pour un
 * alias tapé en entier, `RANK_META` par studio, éditeur ou tag), `null` sinon. Un alias compte
 * comme le titre : le meilleur des deux l'emporte.
 */
export function searchRank(game: Game, query: string | Query): number | null {
  const q = typeof query === "string" ? prepare(query) : query;
  let best = rankTitle(prepareTitle(game.title), q);
  for (const alias of game.aliases ?? []) {
    const a = prepareTitle(alias);
    // Alias tapé en entier : c'est le jeu que l'utilisateur a désigné (« cod » avant Code Vein).
    if (q.compact && a.compact === q.compact) return RANK_ALIAS;
    const r = rankTitle(a, q);
    if (r !== null && (best === null || r < best)) best = r;
  }
  if (best !== null) return best;
  return metaMatch(game, q) ? RANK_META : null;
}
