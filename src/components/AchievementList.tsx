import { useEffect, useId, useState, type ReactNode } from "react";
import { rarityStore } from "../lib/achievements";
import { hoursLeft, outlookOf, planOf, trophySites } from "../lib/advice";
import {
  achievementGuides,
  achievementMarks,
  achievementTips,
  achievementTodo,
  addAchievementGoal,
  gameAchievements,
  openAchievementGuide,
  openAchievementHelp,
  openTipSource,
  PLATFORM_LABEL,
  removeAchievementGoal,
  revealAchievement,
  setAchievementDone,
  setAchievementMissable,
  setAchievementNote,
  setAchievementTodo,
  type Achievement,
  type AchievementGuides,
  type AchievementMarks,
  type AchievementTips,
  type Game,
  type HelpTarget,
} from "../lib/api";
import { formatDate, formatPercent } from "../lib/format";
import { completionHours, GOAL_MAX, GUIDE_MODE_KEY, GUIDE_MODES, isConsole, isGoal, progressOf, shown, tipSources, todoCount, withTips, type GuideMode } from "../lib/guide";
import { t } from "../lib/i18n";
import { guidesFor } from "../lib/playerGuides";
import { remember, remembered } from "../lib/library";
import { AchievementRow, type RowActions, type RowMap } from "./AchievementRow";
import { AchievementMap, type GameMapState } from "./GameMap";
import { askedBy } from "../lib/gameMap";
import { TrophyIcon } from "./Icons";
import { InlineInput } from "./InlineInput";
import { Mascot } from "./Mascot";
import { GuideCards, PlayerGuides, usePlayerGuides } from "./PlayerGuides";

export { AchievementIcon } from "./AchievementRow";

type Load = { state: "idle" } | { state: "loading" } | { state: "ready"; list: Achievement[] } | { state: "error" };
type GuidesLoad = { state: "loading" } | { state: "ready"; data: AchievementGuides } | { state: "error"; message: string };

function GuidesPanel({ id, game, load, onError }: { id: string; game: Game; load: GuidesLoad; onError: (message: string) => void }) {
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
    <section className="guides" id={id} aria-labelledby={`guides-${game.id}`}>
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
      <div className="guides__sites" role="group" aria-label={text.sites}>
        <span className="guides__label">{text.sites}</span>
        {trophySites(game.emulation !== null).map((site) => (
          <button key={site} type="button" className="ach__act" data-nav title={text.siteOpen(text.siteNames[site])} aria-label={text.siteOpen(text.siteNames[site])} onClick={() => help(site)}>
            {text.siteNames[site]}
          </button>
        ))}
      </div>
      <p className="guides__note">{text.sitesNote}</p>
    </section>
  );
}

function GuideHeader({ game, list, marks, children }: { game: Game; list: Achievement[]; marks: AchievementMarks; children: ReactNode }) {
  const text = t.fiche.achievements;
  const p = progressOf(list);
  const outlook = outlookOf(list, marks);
  const toGo = hoursLeft(game.hltb, game.playtimeMinutes);
  const total = completionHours(game.hltb);
  const summary = text.progress(p.unlocked, p.total, p.percent);
  const chance = p.left > 0 && outlook.rarest !== null && text.outlookWhy(formatPercent(outlook.rarest), rarityStore(list[0].store));
  const facts = [
    outlook.level && text.outlook[outlook.level],
    outlook.missable > 0 && text.missableCount(outlook.missable),
    outlook.online > 0 && text.onlineCount(outlook.online),
    toGo !== null ? text.hoursLeft(toGo) : total !== null && text.fullTime(total),
  ].filter(Boolean);
  return (
    <div className="achs__head">
      {p.total > 0 && p.left === 0 && <span className="achs__cat"><Mascot scene="success" hover="success" /></span>}
      <div className="achs__sum">
        <h3>{p.left === 0 ? text.done : text.left(p.left)}</h3>
        <p className="achs__note">{[summary, chance].filter(Boolean).join(" · ")}</p>
        {p.left > 0 && facts.length > 0 && <p className="achs__note">{facts.join(" · ")}</p>}
      </div>
      <div className="achs__tools">{children}</div>
    </div>
  );
}

interface Props {
  game: Game;
  expanded?: boolean;
  onHunt?: (game: Game | null) => void;
  map?: GameMapState | null;
  onMap?: (categories: string[]) => void;
}

export function AchievementList({ game, expanded = false, onHunt, map, onMap }: Props) {
  const [open, setOpen] = useState(expanded);
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [mode, setMode] = useState<GuideMode>(() => (expanded ? remembered(GUIDE_MODE_KEY, GUIDE_MODES, "all") : "all"));
  const [todo, setTodo] = useState<ReadonlySet<string>>(() => new Set());
  const [marks, setMarks] = useState<AchievementMarks>({});
  const [tips, setTips] = useState<AchievementTips | null>(null);
  const [revealed, setRevealed] = useState<Record<string, Achievement>>({});
  const [adding, setAdding] = useState(false);
  const [helping, setHelping] = useState(false);
  const helpId = useId();
  const [mapped, setMapped] = useState<string | null>(null);
  const [guides, setGuides] = useState<GuidesLoad>({ state: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const unlocked = game.achievements?.unlocked ?? 0;
  const total = game.achievements?.total ?? 0;
  const store = game.achievements?.store;
  const manual = !game.achievements || game.achievements.store === "manual";
  const guideMode = expanded && mode !== "all";
  const shared = usePlayerGuides(game, expanded);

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
  }, [open, game.id, unlocked, store]);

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

  useEffect(() => {
    if (!expanded) return;
    let alive = true;
    achievementMarks(game.id)
      .then((next) => alive && setMarks(next))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [expanded, game.id]);

  useEffect(() => {
    if (!expanded || load.state !== "ready") return;
    let alive = true;
    achievementTips(game.id, Object.keys(revealed))
      .then((next) => alive && setTips(next))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [expanded, game.id, load.state, unlocked, revealed]);

  useEffect(() => {
    if (!guideMode && !helping) return;
    let alive = true;
    achievementGuides(game.id)
      .then((data) => alive && setGuides({ state: "ready", data }))
      .catch((e: unknown) => alive && setGuides({ state: "error", message: String(e) }));
    return () => {
      alive = false;
    };
  }, [guideMode, helping, game.id]);

  if (!expanded && total === 0) return null;
  const text = t.fiche.achievements;
  const fail = (e: unknown) => setNotice(String(e));
  const raw = load.state === "ready" ? load.list : [];
  const list = raw.map((a) => (a.hidden && !a.unlocked && revealed[a.apiName] ? { ...revealed[a.apiName], unlocked: a.unlocked } : a));
  const choose = (m: GuideMode) => {
    setMode(m);
    remember(GUIDE_MODE_KEY, m);
  };
  const steamGuides = guides.state === "ready" ? guides.data.steam : game.platform === "steam";
  const actionsFor = (a: Achievement): RowActions | undefined =>
    expanded
      ? {
          onTodo: () =>
            setAchievementTodo(game.id, a.apiName, !todo.has(a.apiName))
              .then((next) => setTodo(new Set(next)))
              .catch(fail),
          onHelp: (target) => void openAchievementHelp(game.id, target, a.apiName, a.apiName in revealed).catch(() => setNotice(text.openError)),
          onNote: (note) => void setAchievementNote(game.id, a.apiName, note).then(setMarks).catch(fail),
          onMissable: () => void setAchievementMissable(game.id, a.apiName, !marks[a.apiName]?.missable).then(setMarks).catch(fail),
          onReveal: () => revealAchievement(game.id, a.apiName).then((full) => setRevealed((r) => ({ ...r, [a.apiName]: full }))).catch(fail),
          onSource: (source) => void openTipSource(game.id, a.apiName, source).catch(() => setNotice(text.openError)),
          onWrite: shared.canWrite ? () => shared.write(a.apiName) : undefined,
          onDone: manual ? () => void setAchievementDone(game.id, a.apiName, !a.unlocked).then(setMarks).catch(fail) : undefined,
          onRemove: manual && isGoal(a) ? () => void removeAchievementGoal(game.id, a.apiName).then((next) => setLoad({ state: "ready", list: next })).catch(fail) : undefined,
        }
      : undefined;
  const addGoal = (name: string) => void addAchievementGoal(game.id, name).then((next) => setLoad({ state: "ready", list: next })).catch(fail);
  const known = withTips(marks, tips);
  const rows = shown(list, expanded ? mode : "all", todo);
  const p = progressOf(list);
  const counts: Record<GuideMode, number> = { all: p.total, remaining: p.left, plan: p.left, todo: todoCount(list, todo) };
  const ready = load.state === "ready";
  const empty = ready && list.length > 0 && rows.length === 0 ? (mode === "todo" ? text.noTodo : text.done) : null;
  const listed = list.some((a) => !isGoal(a));
  const origin = !expanded || !manual || !ready ? null : !listed ? text.manualNone : list.some(isConsole) ? text.manualConsole : game.platform === "steam" ? text.manualSteam : text.manualList(PLATFORM_LABEL[game.platform]);
  const sources = tipSources(tips);
  const tipNote = !ready || !listed || p.left === 0 ? null : sources.length > 0 ? text.tipsBy(sources) : text.tipsNone;
  const mapOf = (a: Achievement): RowMap | undefined => {
    const categories = map?.map.links.filter((l) => l.achievement === a.apiName).map((l) => l.category) ?? [];
    if (!map || categories.length === 0) return undefined;
    return {
      left: askedBy(map.map, a.apiName).filter((p) => !map.found.has(p.id)).length,
      open: mapped === a.apiName,
      onToggle: () => setMapped((m) => (m === a.apiName ? null : a.apiName)),
      panel: <AchievementMap game={game} state={map} achievement={a.apiName} onOpen={() => onMap?.(categories)} />,
    };
  };
  const row = (a: Achievement) => {
    const written = guidesFor(shared.guides, a);
    return (
      <AchievementRow
        key={a.apiName}
        a={a}
        mark={marks[a.apiName]}
        todo={todo.has(a.apiName)}
        showTodo={guideMode}
        steamGuides={steamGuides}
        actions={actionsFor(a)}
        tip={tips?.tips[a.apiName]}
        tipChecked={tips ? formatDate(Date.parse(tips.checked) / 1000) : undefined}
        map={mapOf(a)}
        guideCount={written.length}
        guides={written.length > 0 && <GuideCards guides={written} shared={shared} list={list} inRow />}
      />
    );
  };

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
      {open && ready && list.length === 0 && !manual && <p className="achs__note">{text.empty}</p>}
      {origin && <p className="achs__note achs__origin">{origin}</p>}
      {expanded && list.length > 0 && (
        <>
          <GuideHeader game={game} list={list} marks={known}>
            <button type="button" className="btn-ghost" data-nav aria-expanded={helping} aria-controls={helping ? helpId : undefined} onClick={() => setHelping((h) => !h)}>
              {text.help}
            </button>
            {onHunt && (p.left > 0 || game.hunted) && (
              <button type="button" className="btn-ghost" data-nav title={text.huntHint} onClick={() => onHunt(game.hunted ? null : game)}>
                <TrophyIcon /> {game.hunted ? text.huntStop : text.hunt}
              </button>
            )}
          </GuideHeader>
          {helping && <GuidesPanel id={helpId} game={game} load={guides} onError={setNotice} />}
          <div className="seg achs__modes" role="radiogroup" aria-label={text.modeLabel}>
            {GUIDE_MODES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} data-nav onClick={() => choose(m)}>
                {text.modes[m]} <em>{counts[m]}</em>
              </button>
            ))}
          </div>
        </>
      )}
      {expanded && manual && load.state !== "loading" && (
        <div className="achs__goal">
          {adding ? (
            <InlineInput maxLength={GOAL_MAX} label={text.goalLabel} placeholder={text.goalPlaceholder} className="ach__input" onSubmit={addGoal} onDone={() => setAdding(false)} />
          ) : (
            <button type="button" className="ach__act" data-nav onClick={() => setAdding(true)}>
              {text.goalAdd}
            </button>
          )}
        </div>
      )}
      <PlayerGuides game={game} shared={shared} list={list} />
      {notice && <p className="achs__note achs__note--warn" role="status">{notice}</p>}
      {empty && <p className="achs__note">{empty}</p>}
      {open && rows.length > 0 && mode !== "plan" && (
        <ol className="achs__list" aria-label={text.label(game.title)}>
          {rows.map(row)}
        </ol>
      )}
      {open && rows.length > 0 && mode === "plan" && (
        <div className="achs__plan">
          <p className="achs__note">{text.planNote}</p>
          {planOf(rows, known).map((step) => (
            <section key={step.id} className="achs__step" aria-labelledby={`step-${game.id}-${step.id}`}>
              <h4 id={`step-${game.id}-${step.id}`}>
                {text.steps[step.id].title} <em>{step.list.length}</em>
              </h4>
              <p className="achs__note">{text.steps[step.id].help}</p>
              <ol className="achs__list">{step.list.map(row)}</ol>
            </section>
          ))}
        </div>
      )}
      {expanded && rows.length > 0 && tipNote && <p className="achs__note">{tipNote}</p>}
    </div>
  );
}
