import { useEffect, useState, type ReactNode } from "react";
import { hasBuilds } from "../lib/addGames";
import { gameScreenshots, PLATFORM_LABEL, STATUS_LABEL, type Collection, type Game } from "../lib/api";
import { formatAchievements, formatPlaytime, installBadge } from "../lib/format";
import { finishOf, finishText, habitOf, type Habits } from "../lib/freeTime";
import { formatNumber, t } from "../lib/i18n";
import { latestEntry, showsResume } from "../lib/resume";
import { listed, versionLabel } from "../lib/versions";
import { Logo } from "./Art";
import type { CouchPanelKind } from "./CouchPanels";
import { lastSessionText, storyLeft, useLastSession } from "./GameStrip";
import { BoardIcon, ChevronRightIcon, ImageIcon, NoteIcon, PlayIcon, SaveIcon, StackIcon, StarIcon, TrophyIcon, TvIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";

interface Props {
  game: Game;
  live: boolean;
  habits: Habits | null;
  collections: readonly Collection[];
  onPlay: (game: Game) => void;
  onFavorite: (game: Game) => void;
  onOpen: (kind: CouchPanelKind) => void;
}

function useShotCount(id: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    setCount(0);
    gameScreenshots(id)
      .then((shots) => alive && setCount(shots.filter((s) => !s.video).length))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);
  return count;
}

export function CouchFiche({ game, live, habits, collections, onPlay, onFavorite, onOpen }: Props) {
  const last = lastSessionText(game, useLastSession(game.id, live));
  const shots = useShotCount(game.id);
  const install = installBadge(game.installState);
  const a = game.achievements;
  const h = game.hltb;
  const text = t.extras.couch;
  const entry = latestEntry(game);
  const finish = habits && finishOf(game, habitOf(game, habits));
  const stats: [string, string, string | null][] = [
    [text.stats.playtime, formatPlaytime(game.playtimeMinutes), game.playtimeSource === "ludex" ? text.stats.tracked : null],
    [text.stats.lastSession, game.lastPlayed ? last.text : text.neverLaunched, null],
  ];
  if (a) stats.push([text.stats.achievements, formatAchievements(a.unlocked, a.total), a.total ? text.percent(Math.floor((a.unlocked * 100) / a.total)) : null]);
  if (h && h.main !== null) stats.push([text.stats.lifespan, text.stats.story(formatPlaytime(h.main)), finish ? finishText(finish) : storyLeft(h.main, game.playtimeMinutes)]);
  const inside = collections.filter((c) => !c.rules && listed(c, game)).length;
  const choice = (kind: CouchPanelKind, icon: ReactNode, label: string, value?: string | null, spoken?: string) => (
    <button type="button" className="btn-ghost" data-couch-btn={kind} aria-label={spoken} onClick={() => onOpen(kind)}>
      {icon} {label}
      {value && <em>{value}</em>}
    </button>
  );
  return (
    <section className="couch__fiche" data-scroll aria-label={text.ficheLabel(game.title)}>
      <p className="couch__meta">
        {live && <span className="live">{text.inGame}</span>}
        <span>{PLATFORM_LABEL[game.platform]}{game.details?.developers[0] ? ` · ${game.details.developers[0]}` : ""}</span>
      </p>
      <Logo game={game} className="couch__logo couch__logo--big" />
      {entry && (
        <p className="couch__resume">
          <span>{t.fiche.resume.title}</span>
          <b>{entry.text}</b>
        </p>
      )}
      {game.details?.description && <p className="couch__desc">{game.details.description}</p>}
      <div className="couch__acts">
        <button type="button" className="btn-play" data-couch-btn="play" onClick={() => onPlay(game)}>
          <PlayIcon /> {game.versions ? text.playVersion(versionLabel(game, game.versions)) : text.play}
        </button>
        {(game.versions || (hasBuilds(game) && game.builds > 1)) &&
          choice("versions", game.versions ? <LauncherIcon platform={game.platform} /> : <ChevronRightIcon />, text.panels.versions, formatNumber(game.versions?.length ?? game.builds))}
        <button type="button" className={`btn-ghost ${game.favorite ? "is-on" : ""}`} data-couch-btn="favorite" onClick={() => onFavorite(game)}>
          <StarIcon filled={game.favorite} /> {game.favorite ? text.inFavorites : text.addFavorite}
        </button>
        {install && <span className="live is-pending">{install}</span>}
      </div>
      <div className="couch__acts couch__acts--more">
        {a && a.total > 0 && choice("achievements", <TrophyIcon />, text.stats.achievements)}
        {showsResume(game) && choice("notes", <NoteIcon />, text.panels.notes)}
        {choice("saves", <SaveIcon />, text.panels.saves)}
        {choice("status", <BoardIcon />, game.status ? STATUS_LABEL[game.status] : text.panels.status, null, game.status ? `${text.panels.status}, ${STATUS_LABEL[game.status]}` : undefined)}
        {choice("collections", <StackIcon />, text.panels.collections, inside ? formatNumber(inside) : null)}
        {shots > 0 && choice("shots", <ImageIcon />, text.panels.shots, formatNumber(shots))}
        {choice("screen", <TvIcon />, t.fiche.screen.title)}
      </div>
      <dl className="couch__stats">
        {stats.map(([label, value, note]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            {note && <dd className="couch__note">{note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
