import { Children, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { installDates, MOOD_LABEL, PLATFORM_LABEL, recap, STATUS_LABEL, type Game } from "../lib/api";
import { scrollBehavior } from "../lib/accessibility";
import { formatDuration, formatPlaytime, installBadge, relativeTime } from "../lib/format";
import { finishOf, finishText, habitOf, type Habits } from "../lib/freeTime";
import { downloads, keepTonight, lastAchievement, moodIdeas, pickTonight, pileGames, TONIGHT_WAIT_MS, tonightSettled, type Tonight } from "../lib/home";
import { HUNT_ASK_KEY, huntedCard, nearGames } from "../lib/hunt";
import { downloadDetail, progressBar } from "../lib/install";
import { t } from "../lib/i18n";
import { recentGames, remember, remembered as stored } from "../lib/library";
import { latestEntry } from "../lib/resume";
import { retroSeason } from "../lib/retro";
import type { SectionContext } from "../lib/sections";
import { Art, Logo } from "./Art";
import { Cover } from "./Cover";
import { CoverActions } from "./CoverActions";
import { FreeTime } from "./FreeTime";
import { lastSessionText, useLastSession } from "./GameStrip";
import { HuntBanner, HuntPicker } from "./Hunt";
import { ChevronRightIcon, NoteIcon, PlayIcon } from "./Icons";
import { ResumeRow } from "./ResumeRow";
import { RetroView } from "./RetroView";
import { useFitting } from "./useFitting";
import { useHabits } from "./useHabits";

/** Jeux par rangée d'ambiance et dans « Ta pile ». */
const PER_ROW = 10;
const PILE_ROW = 12;
const ITEM_WIDTH = 148;
const itemsIn = (width: number) => Math.ceil(width / ITEM_WIDTH);

export function HomeView({ games, partial, remembered, playing, openGame, openMenu, play, showMood, hunt, showUndo, notify }: SectionContext) {
  const home = t.library.home;
  const installed = useInstallDates(games);
  const pile = useMemo(() => pileGames(games, installed), [games, installed]);
  const { tonight, settled } = useTonight(games, playing, pile, partial, remembered);
  const hunted = useMemo(() => huntedCard(games), [games]);
  const near = useMemo(() => nearGames(games), [games]);
  const [asking, setAsking] = useState(() => stored(HUNT_ASK_KEY, ["yes", "no"], "yes") === "yes");
  const [picking, setPicking] = useState(false);
  const pickerId = useId();
  const refocus = useRef<string | null>(null);
  const picker = hunted ? picking : asking && settled && near.length > 0;
  const tonightId = (hunted ?? tonight?.game)?.id;
  const resume = useMemo(() => recentGames(games, 5).filter((g) => g.id !== tonightId).slice(0, 4), [games, tonightId]);
  const root = useRef<HTMLDivElement>(null);
  const fitting = useFitting(root, itemsIn);
  const habits = useHabits(playing);
  const perRow = Math.max(PER_ROW, fitting);
  const ideas = useMemo(() => moodIdeas(games, perRow, new Set(tonightId ? [tonightId] : [])), [games, tonightId, perRow]);
  const pending = useMemo(() => downloads(games), [games]);
  const pileShown = pile.filter((g) => g.id !== tonightId).slice(0, Math.max(PILE_ROW, fitting));

  useEffect(() => {
    const target = refocus.current && root.current?.querySelector<HTMLElement>(refocus.current);
    if (!target) return;
    refocus.current = null;
    target.focus();
  });

  return (
    <div className="home" data-nav-2d ref={root}>
      {hunted && (
        <HuntBanner key={hunted.id} card={hunted} live={playing.has(hunted.id)} picking={picking} pickerId={pickerId} onPick={() => setPicking((p) => !p)} openGame={openGame} play={play} showUndo={showUndo} notify={notify} />
      )}
      {!hunted && tonight && !settled && <section className="tonight" aria-hidden="true" />}
      {!hunted && tonight && settled && <TonightBanner tonight={tonight} habits={habits} live={playing.has(tonight.game.id)} openGame={openGame} play={play} />}
      {picker && (
        <HuntPicker
          id={pickerId}
          near={near}
          current={hunted}
          onChoose={(game) => {
            refocus.current = ".hunt .tonight__acts button";
            setPicking(false);
            hunt(game);
          }}
          onClose={() => {
            refocus.current = hunted ? ".hunt [aria-expanded]" : "[data-nav]";
            setPicking(false);
            if (!hunted) {
              setAsking(false);
              remember(HUNT_ASK_KEY, "no");
            }
          }}
          onStop={() => {
            refocus.current = ".tonight:not(.hunt) button";
            setPicking(false);
            setAsking(false);
            remember(HUNT_ASK_KEY, "no");
            hunt(null);
          }}
        />
      )}
      <Facts games={games} playing={playing} openGame={openGame} />
      <FreeTime games={games} playing={playing} openGame={openGame} play={play} habits={habits} />
      <ResumeRow games={resume} playing={playing} onSelect={openGame} onPlay={play} onMenu={openMenu} nav />
      {pending.length > 0 && (
        <Downloads games={pending} openGame={openGame} />
      )}
      {ideas.map(({ mood, count, games: list }) => (
        <Shelf
          key={mood}
          title={MOOD_LABEL[mood]}
          count={count}
          onTitle={() => showMood(mood)}
          titleHint={home.moodHint(MOOD_LABEL[mood])}
        >
          {list.map((g) => (
            <ShelfItem key={g.id} game={g} meta={playing.has(g.id) ? <span className="live">{t.library.inGame}</span> : relativeTime(g.lastPlayed)} openGame={openGame} openMenu={openMenu} play={play} />
          ))}
        </Shelf>
      ))}
      {pileShown.length > 0 && (
        <Shelf title={home.pile} count={pile.length} note={home.pileNote}>
          {pileShown.map((g) => (
            <ShelfItem
              key={g.id}
              game={g}
              meta={g.status === "todo" ? STATUS_LABEL.todo : installed.has(g.id) ? home.installed(relativeTime(installed.get(g.id)!)) : PLATFORM_LABEL[g.platform]}
              openGame={openGame}
              openMenu={openMenu}
              play={play}
            />
          ))}
        </Shelf>
      )}
    </div>
  );
}

function useTonight(games: Game[], playing: ReadonlySet<string>, pile: Game[], partial: boolean, remembered: boolean) {
  const [waited, setWaited] = useState(() => performance.now() >= TONIGHT_WAIT_MS);
  const [kept, setKept] = useState<Tonight | null>(null);
  const pick = useMemo(() => pickTonight(games, playing, pile), [games, playing, pile]);
  const tonight = useMemo(() => keepTonight(pick, kept, games), [pick, kept, games]);
  const settled = tonightSettled(tonight, partial && !remembered, waited);

  useEffect(() => {
    if (!partial || waited) return;
    const timer = window.setTimeout(() => setWaited(true), Math.max(0, TONIGHT_WAIT_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [partial, waited]);

  useEffect(() => {
    if (tonight?.reason === "live") setKept(null);
    else if (partial && settled) setKept(tonight);
  }, [tonight, partial, settled]);

  return { tonight, settled };
}

/** Dates d'installation, relues quand la liste des jeux change (scan, jeu ajouté ou retiré). */
function useInstallDates(games: Game[]): ReadonlyMap<string, number> {
  const [dates, setDates] = useState<ReadonlyMap<string, number>>(() => new Map());
  const ids = useMemo(() => games.map((g) => g.id).sort().join("\n"), [games]);
  useEffect(() => {
    let alive = true;
    installDates()
      .then((all) => alive && setDates(new Map(Object.entries(all))))
      .catch(() => {}); // sans dates, la pile est rangée par titre
    return () => {
      alive = false;
    };
  }, [ids]);
  return dates;
}

/** Bannière « Ce soir » : le jeu à reprendre, son temps de jeu, sa dernière session et Jouer. */
function TonightBanner({ tonight, live, habits, openGame, play }: { tonight: Tonight; live: boolean; habits: Habits | null } & Pick<SectionContext, "openGame" | "play">) {
  const { game, reason } = tonight;
  const last = lastSessionText(game, useLastSession(game.id, live));
  const home = t.library.home;
  const finish = habits && finishOf(game, habitOf(game, habits));
  const facts = [
    game.playtimeMinutes !== null && game.playtimeMinutes > 0 ? home.played(formatPlaytime(game.playtimeMinutes)) : null,
    game.lastPlayed ? home.lastSession(last.text) : null,
    game.status && reason !== "playing" ? STATUS_LABEL[game.status] : null,
    finish ? finishText(finish) : null,
  ].filter(Boolean);
  const install = installBadge(game.installState);
  const entry = latestEntry(game);
  return (
    <section className="tonight" aria-labelledby="tonight-title" data-game={game.id}>
      <Art game={game} className="tonight__art" clip />
      <div className="tonight__body">
        <p className="tonight__eyebrow">
          <span id="tonight-title">{home.tonight}</span>
          {live ? <span className="live">{t.library.inGame}</span> : <span>{home.reason[reason]}</span>}
        </p>
        <Logo game={game} className="tonight__logo" />
        {facts.length > 0 && <p className="tonight__facts" title={last.title}>{facts.join(" · ")}</p>}
        {entry && (
          <p className="tonight__resume" title={entry.text}>
            <NoteIcon />
            <span><span className="sr-only">{t.fiche.resume.title}, </span>{entry.text}</span>
          </p>
        )}
        <div className="tonight__acts">
          <button type="button" className="btn-play" data-nav onClick={() => play(game)} aria-label={t.library.playGame(game.title)}><PlayIcon /> {t.library.play}</button>
          <button type="button" className="btn-ghost" data-nav onClick={() => openGame(game)}>{home.details}</button>
          {install && <span className="live is-pending">{install}</span>}
        </div>
      </div>
    </section>
  );
}

/** Ligne d'infos : temps de la semaine (récap) et dernier succès (vitrine), sans plus. */
function Facts({ games, playing, openGame }: Pick<SectionContext, "games" | "playing" | "openGame">) {
  const [week, setWeek] = useState<{ secs: number; sessions: number } | null>(null);
  // Relu à l'ouverture et quand une partie commence ou se termine.
  useEffect(() => {
    let alive = true;
    recap("week", 0)
      .then((r) => alive && setWeek({ secs: r.totalSecs, sessions: r.sessions }))
      .catch(() => {}); // sans historique, la ligne n'a que le dernier succès
    return () => {
      alive = false;
    };
  }, [playing]);
  const achievement = useMemo(() => lastAchievement(games), [games]);
  const season = retroSeason(new Date());
  const [retro, setRetro] = useState(false);
  const closeRetro = useCallback(() => setRetro(false), []);
  if (!(week && week.secs > 0) && !achievement) return null;
  const home = t.library.home;
  return (
    <ul className="facts" aria-label={home.facts}>
      {week && week.secs > 0 && (
        <li>
          {home.thisWeek} <b>{formatDuration(week.secs)}</b>
          <span>{home.sessions(week.sessions)}</span>
        </li>
      )}
      {achievement && (
        <li>
          <button type="button" data-nav onClick={() => openGame(achievement.game)} title={home.openDetails(achievement.game.title)}>
            {home.lastAchievement} <b>{achievement.game.title}</b>
            <span>{relativeTime(achievement.at)}</span>
          </button>
        </li>
      )}
      {season && (
        <li>
          <button type="button" data-nav onClick={() => setRetro(true)}>
            <b>{t.activity.retro.home(season.year)}</b>
            <span>{t.activity.retro.homeHint}</span>
          </button>
          {retro && <RetroView back={season.back} year={season.year} games={games} onClose={closeRetro} />}
        </li>
      )}
    </ul>
  );
}

function Downloads({ games, openGame }: { games: Game[] } & Pick<SectionContext, "openGame">) {
  return (
    <ul className="loads" aria-label={t.library.home.downloads}>
      {games.map((g) => {
        const bar = progressBar(g.installState);
        const detail = downloadDetail(g.download);
        return (
          <li key={g.id} data-game={g.id}>
            <button type="button" className="loads__item" data-nav onClick={() => openGame(g)}>
              <Cover game={g} />
              <span className="loads__text">
                <b>{g.title}</b>
                <span className="loads__state">
                  <span className="live is-pending">{installBadge(g.installState)}</span>
                  {detail && <span>{detail}</span>}
                </span>
                {bar !== null && (
                  <span className={`loads__track${g.installState.kind === "paused" ? " is-paused" : ""}`} aria-hidden="true"><span style={{ width: `${bar}%` }} /></span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function useShelfMoves(count: number) {
  const ref = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const start = el.scrollLeft <= 1;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, [count]);
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: scrollBehavior() });
  };
  return { ref, edges, move };
}

interface ShelfProps {
  title: string;
  count: number;
  lead?: ReactNode;
  note?: string;
  /** Titre cliquable (ambiance : ses jeux dans « Tous les jeux »). */
  onTitle?: () => void;
  titleHint?: string;
  children: ReactNode;
}

/** Rangée horizontale de jaquettes, avec son titre. */
export function Shelf({ title, count, lead, note, onTitle, titleHint, children }: ShelfProps) {
  const { ref, edges, move } = useShelfMoves(Children.count(children));
  const head = (
    <>
      {lead}{title}<em><span className="sr-only">, </span>{count}</em>
      {onTitle && <ChevronRightIcon />}
    </>
  );
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf__bar">
        {onTitle ? (
          // Titre de rangée cliquable : un bouton dans un titre, pour rester dans le plan des titres.
          <h3 className="shelf__heading">
            <button type="button" className="shelf__title is-link" data-nav onClick={onTitle} title={titleHint}>{head}</button>
          </h3>
        ) : (
          <h3 className="shelf__title">{head}</h3>
        )}
        {note && <span className="shelf__note">{note}</span>}
        {!(edges.start && edges.end) && (
          <span className="shelf__moves">
            <button type="button" tabIndex={-1} disabled={edges.start} aria-label={t.library.home.shelfBack} title={t.library.home.shelfBack} onClick={() => move(-1)}><ChevronRightIcon /></button>
            <button type="button" tabIndex={-1} disabled={edges.end} aria-label={t.library.home.shelfNext} title={t.library.home.shelfNext} onClick={() => move(1)}><ChevronRightIcon /></button>
          </span>
        )}
      </div>
      <ul className="shelf__row" ref={ref}>{children}</ul>
    </section>
  );
}

/** Jaquette d'une rangée : clic = fiche, double clic = jouer. */
function ShelfItem({ game, meta, openGame, openMenu, play }: { game: Game; meta: ReactNode } & Pick<SectionContext, "openGame" | "openMenu" | "play">) {
  // Nom = titre, description = la ligne sous la jaquette (dernière partie, état d'installation…).
  const metaId = useId();
  return (
    <li className="shelf__item" data-game={game.id}>
      <button type="button" className="shelf__hit" data-nav onClick={() => openGame(game)} onDoubleClick={() => play(game)} aria-label={game.title} aria-describedby={metaId}>
        <Cover game={game} progress />
        <span className="shelf__name">{game.title}</span>
        <span className="shelf__meta" id={metaId}>{meta}</span>
      </button>
      <div className="shelf__over"><CoverActions game={game} onPlay={play} onMenu={openMenu} /></div>
    </li>
  );
}
