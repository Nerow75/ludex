import { useEffect, useState } from "react";
import {
  achievementGuides,
  achievementTodo,
  gameAchievements,
  openAchievementGuide,
  openAchievementHelp,
  PLATFORM_LABEL,
  setAchievementTodo,
  type Achievement,
  type AchievementGuides,
  type Game,
  type HelpTarget,
} from "../lib/api";
import { formatDate, formatPercent, relativeTime } from "../lib/format";
import { completionHours, GUIDE_MODE_KEY, GUIDE_MODES, isSecret, progressOf, shown, todoCount, type GuideMode } from "../lib/guide";
import { t } from "../lib/i18n";
import { remember, remembered } from "../lib/library";
import { TrophyIcon } from "./Icons";

/** Icône d'un succès (CDN de Steam ou de GOG), coupe dessinée si elle manque ou ne charge pas. */
export function AchievementIcon({ src, className = "" }: { src: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={`ach-icon ${className}`}>
      {src && failed !== src ? (
        <img src={src} alt="" loading="lazy" draggable={false} onError={() => setFailed(src)} />
      ) : (
        <TrophyIcon />
      )}
    </span>
  );
}

interface RowActions {
  todo: boolean;
  guide: boolean;
  onTodo: () => void;
  onHelp: (target: HelpTarget) => void;
}

function AchievementRow({ a, actions }: { a: Achievement; actions?: RowActions }) {
  const secret = isSecret(a);
  const text = t.fiche.achievements;
  const label = secret ? text.hidden : a.name;
  const percent = a.globalPercent !== null ? text.players(formatPercent(a.globalPercent), PLATFORM_LABEL[a.store]) : null;
  return (
    <li className={`ach ${a.unlocked ? "is-unlocked" : ""} ${actions?.todo ? "is-todo" : ""}`}>
      <AchievementIcon src={a.unlocked ? a.icon : a.iconGray} />
      <span className="ach__text">
        <span className="ach__name">{label}</span>
        <span className="ach__desc">{secret ? text.hiddenDesc : a.description}</span>
      </span>
      <span className="ach__side">
        {percent && <span>{percent}</span>}
        {a.unlocked && (
          <span className="ach__when" title={a.unlockedAt ? formatDate(a.unlockedAt) : undefined}>
            {a.unlockedAt ? text.unlockedAgo(relativeTime(a.unlockedAt)) : text.unlocked}
          </span>
        )}
      </span>
      {actions && (
        <span className="ach__acts">
          <button
            type="button"
            className="ach__act ach__act--todo"
            data-nav
            aria-pressed={actions.todo}
            aria-label={actions.todo ? text.unmarkTodo(label) : text.markTodo(label)}
            onClick={actions.onTodo}
          >
            {text.todo}
          </button>
          {actions.guide && (
            <button type="button" className="ach__act" data-nav aria-label={text.guideLabel(label)} title={text.guideLabel(label)} onClick={() => actions.onHelp("guides")}>
              {text.guide}
            </button>
          )}
          <button type="button" className="ach__act" data-nav aria-label={text.videoLabel(label)} title={text.videoLabel(label)} onClick={() => actions.onHelp("video")}>
            {text.video}
          </button>
        </span>
      )}
    </li>
  );
}

type Load = { state: "idle" } | { state: "loading" } | { state: "ready"; list: Achievement[] } | { state: "error" };
type GuidesLoad = { state: "loading" } | { state: "ready"; data: AchievementGuides } | { state: "error"; message: string };

function GuidesPanel({ game, load, onError }: { game: Game; load: GuidesLoad; onError: (message: string) => void }) {
  const text = t.fiche.achievements;
  const fail = () => onError(text.openError);
  const help = (target: HelpTarget) => openAchievementHelp(game.id, target).catch(fail);
  const data = load.state === "ready" ? load.data : null;
  let note: string | null = null;
  if (load.state === "loading") note = text.guidesLoading;
  else if (load.state === "error") note = load.message;
  else if (data && !data.steam) note = text.guidesNoSteam;
  else if (data && data.error) note = data.error;
  else if (data && !data.key && data.guides.length === 0) note = text.guidesNoKey;
  else if (data && data.guides.length === 0) note = text.guidesNone;
  return (
    <section className="guides" aria-labelledby={`guides-${game.id}`}>
      <div className="guides__head">
        <h4 id={`guides-${game.id}`}>{text.guidesTitle}</h4>
        <span className="guides__links">
          {data?.steam && (
            <button type="button" className="btn-ghost" data-nav onClick={() => help("guides")}>
              {text.guidesAll}
            </button>
          )}
          <button type="button" className="btn-ghost" data-nav onClick={() => help("video")}>
            {text.guidesVideo}
          </button>
        </span>
      </div>
      {note && <p className="achs__note" aria-live="polite">{note}</p>}
      {data && data.guides.length > 0 && (
        <ul className="guides__list">
          {data.guides.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                className="guides__item"
                data-nav
                aria-label={text.guideOpen(g.title)}
                onClick={() => openAchievementGuide(game.id, g.id).catch(fail)}
              >
                {g.previewUrl ? <img className="guides__thumb" src={g.previewUrl} alt="" loading="lazy" draggable={false} /> : <span className="guides__thumb"><TrophyIcon /></span>}
                <span className="guides__text">
                  <span className="guides__title">{g.title}</span>
                  <span className="guides__meta">
                    {[g.author ? text.guideBy(g.author) : null, g.positive !== null ? text.guidePositive(g.positive, g.votes) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && data.guides.length > 0 && <p className="guides__note">{text.guidesNote}</p>}
    </section>
  );
}

function GuideHeader({ game, list }: { game: Game; list: Achievement[] }) {
  const text = t.fiche.achievements;
  const p = progressOf(list);
  const hours = completionHours(game.hltb);
  const summary = text.progress(p.unlocked, p.total, p.percent);
  return (
    <div className="achs__head">
      <p className="achs__summary">{summary}</p>
      <div className="achs__meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} aria-label={summary}>
        <span style={{ width: `${p.percent}%` }} />
      </div>
      <p className="achs__note">
        {p.left === 0 ? text.done : text.left(p.left)}
        {p.left > 0 && hours !== null && <> · {text.fullTime(hours)}</>}
      </p>
    </div>
  );
}

export function AchievementList({ game, expanded = false }: { game: Game; expanded?: boolean }) {
  const [open, setOpen] = useState(expanded);
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [mode, setMode] = useState<GuideMode>(() => (expanded ? remembered(GUIDE_MODE_KEY, GUIDE_MODES, "all") : "all"));
  const [todo, setTodo] = useState<ReadonlySet<string>>(() => new Set());
  const [guides, setGuides] = useState<GuidesLoad>({ state: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const unlocked = game.achievements?.unlocked ?? 0;
  const total = game.achievements?.total ?? 0;
  const guideMode = expanded && mode !== "all";

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoad((l) => (l.state === "ready" ? l : { state: "loading" }));
    gameAchievements(game.id)
      .then((list) => alive && setLoad({ state: "ready", list }))
      .catch(() => alive && setLoad({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [open, game.id, unlocked]);

  useEffect(() => {
    if (!expanded) return;
    let alive = true;
    achievementTodo(game.id)
      .then((list) => alive && setTodo(new Set(list)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [expanded, game.id, unlocked]);

  const guidesWanted = guideMode && total > 0;
  useEffect(() => {
    if (!guidesWanted) return;
    let alive = true;
    achievementGuides(game.id)
      .then((data) => alive && setGuides({ state: "ready", data }))
      .catch((e: unknown) => alive && setGuides({ state: "error", message: String(e) }));
    return () => {
      alive = false;
    };
  }, [guidesWanted, game.id]);

  if (!game.achievements || total === 0) return null;
  const text = t.fiche.achievements;
  const list = load.state === "ready" ? load.list : [];
  const choose = (m: GuideMode) => {
    setMode(m);
    remember(GUIDE_MODE_KEY, m);
  };
  const steamGuides = guides.state === "ready" && guides.data.steam;
  const actionsFor = (a: Achievement): RowActions | undefined =>
    guideMode && !a.unlocked
      ? {
          todo: todo.has(a.apiName),
          guide: steamGuides,
          onTodo: () =>
            setAchievementTodo(game.id, a.apiName, !todo.has(a.apiName))
              .then((next) => setTodo(new Set(next)))
              .catch((e: unknown) => setNotice(String(e))),
          onHelp: (target) => void openAchievementHelp(game.id, target, a.apiName).catch(() => setNotice(text.openError)),
        }
      : undefined;
  const rows = shown(list, expanded ? mode : "all", todo);
  const p = progressOf(list);
  const counts: Record<GuideMode, number> = { all: p.total, remaining: p.left, todo: todoCount(list, todo) };
  const empty = load.state === "ready" && list.length > 0 && rows.length === 0 ? (mode === "todo" ? text.noTodo : text.done) : null;

  return (
    <div className="achs">
      {!expanded && (
        <button type="button" className="achs__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <TrophyIcon />
          {open ? text.hide : text.show(total)}
        </button>
      )}
      {open && load.state === "loading" && <p className="achs__note">{text.loading}</p>}
      {open && load.state === "error" && <p className="achs__note">{text.error}</p>}
      {open && load.state === "ready" && list.length === 0 && <p className="achs__note">{text.empty}</p>}
      {expanded && list.length > 0 && (
        <>
          {guideMode && <GuideHeader game={game} list={list} />}
          <div className="seg achs__modes" role="radiogroup" aria-label={text.modeLabel}>
            {GUIDE_MODES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} data-nav onClick={() => choose(m)}>
                {text.modes[m]} <em>{counts[m]}</em>
              </button>
            ))}
          </div>
          {guideMode && <GuidesPanel game={game} load={guides} onError={setNotice} />}
        </>
      )}
      {notice && <p className="achs__note achs__note--warn" role="status">{notice}</p>}
      {empty && <p className="achs__note">{empty}</p>}
      {open && rows.length > 0 && (
        <ol className={`achs__list ${guideMode ? "achs__list--guide" : ""}`} aria-label={text.label(game.title)}>
          {rows.map((a) => <AchievementRow key={a.apiName} a={a} actions={actionsFor(a)} />)}
        </ol>
      )}
    </div>
  );
}
