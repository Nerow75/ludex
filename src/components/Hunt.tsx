import { useCallback, useEffect, useId, useRef, useState } from "react";
import { rarityStore } from "../lib/achievements";
import { difficultyOf } from "../lib/advice";
import { achievementTodo, gameAchievements, setAchievementDone, type Achievement, type Game } from "../lib/api";
import { cleanTitle, formatPercent, formatPlaytime, installBadge, relativeTime } from "../lib/format";
import { FICHE_TAB_KEY, GUIDE_MODE_KEY, isGoal, isSecret, progressOf } from "../lib/guide";
import { GOALS, huntedVersion, justUnlocked, nextGoals } from "../lib/hunt";
import { t } from "../lib/i18n";
import { remember } from "../lib/library";
import type { SectionContext } from "../lib/sections";
import { AchievementIcon } from "./AchievementRow";
import { Art, Logo } from "./Art";
import { Cover } from "./Cover";
import { useLastSession } from "./GameStrip";
import { PlayIcon } from "./Icons";
import { Mascot } from "./Mascot";

type Context = Pick<SectionContext, "openGame" | "play" | "showUndo" | "notify">;
type Load = { id: string; list: Achievement[]; todo: ReadonlySet<string> } | { id: string; error: true };

const nowSecs = () => Math.floor(Date.now() / 1000);

function useHuntList(game: Game) {
  const [load, setLoad] = useState<Load | null>(null);
  const [round, setRound] = useState(0);
  const { id } = game;
  const unlocked = game.achievements?.unlocked ?? 0;
  useEffect(() => {
    let alive = true;
    Promise.all([gameAchievements(id), achievementTodo(id).catch(() => [])])
      .then(([list, todo]) => alive && setLoad({ id, list, todo: new Set(todo) }))
      .catch(() => alive && setLoad((known) => (known?.id === id && "list" in known ? known : { id, error: true })));
    return () => {
      alive = false;
    };
  }, [id, unlocked, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { load: load?.id === id ? load : null, reload };
}

function Goal({ a, fresh, onDone }: { a: Achievement; fresh: boolean; onDone?: () => void }) {
  const text = t.fiche.achievements;
  const secret = isSecret(a);
  const level = difficultyOf(a.globalPercent);
  const name = secret ? text.hidden : a.name;
  const fact = fresh
    ? text.unlockedAgo(relativeTime(a.unlockedAt))
    : isGoal(a)
      ? text.goal
      : a.globalPercent !== null && level && `${text.players(formatPercent(a.globalPercent), rarityStore(a.store))} · ${text.levels[level]}`;
  return (
    <li className={`goal ${fresh ? "is-done" : ""}`}>
      <AchievementIcon src={fresh ? a.icon : (a.iconGray ?? a.icon)} className="ach-icon--l" />
      <div className="goal__text">
        <b>{name}</b>
        {secret ? <span>{t.library.hunt.secret}</span> : a.description && <span title={a.description}>{a.description}</span>}
        {fact && <small>{fact}</small>}
      </div>
      {onDone && (
        <button type="button" className="ach__act" data-nav aria-label={text.check(name)} onClick={onDone}>
          {t.library.hunt.done}
        </button>
      )}
    </li>
  );
}

interface BannerProps extends Context {
  card: Game;
  live: boolean;
  picking: boolean;
  pickerId: string;
  onPick: () => void;
}

export function HuntBanner({ card, live, picking, pickerId, onPick, openGame, play, showUndo, notify }: BannerProps) {
  const own = huntedVersion(card);
  const { load, reload } = useHuntList(own);
  const last = useLastSession(own.id, live);
  const titleId = useId();
  const text = t.library.hunt;
  const words = t.fiche.achievements;
  const list = load && "list" in load ? load.list : null;
  const p = list?.length ? progressOf(list) : { unlocked: own.achievements?.unlocked ?? 0, total: own.achievements?.total ?? 0 };
  const left = p.total - p.unlocked;
  const finished = p.total > 0 && left === 0;
  const manual = !own.achievements || own.achievements.store === "manual";
  const fresh = list && !live ? justUnlocked(list, last?.start ?? null, nowSecs()) : [];
  const goals = list ? [...fresh.slice(0, 1), ...nextGoals(list, load && "todo" in load ? load.todo : new Set())].slice(0, GOALS) : [];
  const install = installBadge(card.installState);
  const played = card.playtimeMinutes ? formatPlaytime(card.playtimeMinutes) : null;

  const openLeft = () => {
    remember(FICHE_TAB_KEY, "achievements");
    remember(GUIDE_MODE_KEY, "remaining");
    openGame(card);
  };
  const tick = async (a: Achievement, value: boolean) => {
    try {
      await setAchievementDone(own.id, a.apiName, value);
      reload();
      if (value) showUndo(text.ticked(isSecret(a) ? words.hidden : a.name), () => void tick(a, false));
    } catch (e) {
      notify({ title: text.tickFailed, detail: String(e), error: true });
    }
  };
  const change = (
    <button type="button" className={finished ? "btn-play" : "btn-ghost"} data-nav aria-expanded={picking} aria-controls={pickerId} onClick={onPick}>
      {finished ? text.next : text.change}
    </button>
  );

  return (
    <section className={`tonight hunt ${finished ? "is-finished" : ""}`} aria-labelledby={titleId} data-game={card.id}>
      <Art game={card} className="tonight__art" clip />
      <div className="tonight__body">
        {finished && <span className="hunt__cat"><Mascot scene="success" hover="success" /></span>}
        <p className="tonight__eyebrow">
          <span id={titleId}>{finished ? text.finished(cleanTitle(card.title)) : text.title}</span>
          {live && <span className="live">{t.library.inGame}</span>}
        </p>
        {!finished && <Logo game={card} className="tonight__logo" />}
        {p.total > 0 && <p className="tonight__facts">{finished ? text.finishedFacts(p.total, played) : text.progress(p.unlocked, p.total)}</p>}
        <div className="tonight__acts">
          {!finished && (
            <button type="button" className="btn-play" data-nav onClick={() => play(card)} aria-label={t.library.playGame(card.title)}><PlayIcon /> {t.library.play}</button>
          )}
          {change}
          {finished && <button type="button" className="btn-ghost" data-nav onClick={() => openGame(card)}>{t.library.home.details}</button>}
          {install && <span className="live is-pending">{install}</span>}
        </div>
      </div>
      {!finished && (
        <div className="hunt__goals" aria-busy={!load}>
          <div className="hunt__head">
            <h3>{fresh.length > 0 ? text.after(fresh.length) : live ? text.during : text.before}</h3>
            <button type="button" className="fiche__link" data-nav onClick={openLeft}>{text.all(left)}</button>
          </div>
          {goals.length > 0 && (
            <ul>
              {goals.map((a, i) => (
                <Goal key={i} a={a} fresh={a.unlocked} onDone={manual && !a.unlocked ? () => void tick(a, true) : undefined} />
              ))}
            </ul>
          )}
          {load && !list && <p className="hunt__note">{words.error}</p>}
          {list?.length === 0 && <p className="hunt__note">{text.noList}</p>}
        </div>
      )}
    </section>
  );
}

interface PickerProps {
  id: string;
  near: { game: Game; left: number }[];
  current: Game | null;
  onChoose: (game: Game) => void;
  onClose: () => void;
  onStop: () => void;
}

export function HuntPicker({ id, near, current, onChoose, onClose, onStop }: PickerProps) {
  const text = t.library.hunt;
  const titleId = useId();
  const root = useRef<HTMLElement>(null);
  const asked = current !== null;
  useEffect(() => {
    if (!asked) return;
    const find = (selector: string) => root.current?.querySelector<HTMLElement>(selector);
    (find(".shelf__hit") ?? find("[data-nav]"))?.focus();
  }, [asked]);
  return (
    <section className="hunt-pick" id={id} aria-labelledby={titleId} ref={root}>
      <div className="hunt-pick__head">
        <div>
          <h2 id={titleId}>{text.pick}</h2>
          <p>{near.length > 0 ? text.pickHint : text.pickNone}</p>
        </div>
        <button type="button" className="btn-ghost" data-nav onClick={onClose}>{asked ? text.keep(cleanTitle(current.title)) : text.notNow}</button>
        {asked && <button type="button" className="btn-ghost" data-nav onClick={onStop}>{text.stop}</button>}
      </div>
      {near.length > 0 && (
        <ul className="shelf__row">
          {near.map(({ game, left }) => (
            <li key={game.id} className="shelf__item" data-game={game.id}>
              <button type="button" className="shelf__hit" data-nav onClick={() => onChoose(game)} aria-label={text.choose(game.title, left)}>
                <Cover game={game} />
                <span className="shelf__name">{game.title}</span>
                <span className="shelf__meta">{text.left(left)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
