import { useId, useRef, useState, type ReactNode } from "react";
import { rarityStore } from "../lib/achievements";
import { traitsOf } from "../lib/advice";
import type { Achievement, AchievementMark, AchievementTip, HelpTarget } from "../lib/api";
import { formatDate, formatPercent, relativeTime } from "../lib/format";
import { isGoal, isSecret, NOTE_MAX } from "../lib/guide";
import { t } from "../lib/i18n";
import { CheckIcon, TrophyIcon } from "./Icons";
import { InlineInput } from "./InlineInput";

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

export interface RowActions {
  onTodo: () => void;
  onHelp: (target: HelpTarget) => void;
  onNote: (note: string) => void;
  onMissable: () => void;
  onReveal: () => Promise<void>;
  onDone?: () => void;
  onRemove?: () => void;
  onWrite?: () => void;
  onSource?: (source: number) => void;
}

/** L'astuce sans spoiler se lit tout de suite ; le reste est recouvert jusqu'à un clic. */
function Tip({ tip, label }: { tip: AchievementTip; label: string }) {
  const text = t.fiche.achievements;
  const [shown, setShown] = useState(false);
  return (
    <>
      <p className="ach__tip">{tip.tip}</p>
      {shown && <p className="ach__tip ach__tip--spoiler">{tip.spoiler}</p>}
      {tip.spoiler && (
        <button type="button" className="ach__veil" data-nav aria-expanded={shown} aria-label={shown ? text.tipHideLabel(label) : text.tipShowLabel(label)} onClick={() => setShown((s) => !s)}>
          {!shown && <span className="ach__cover" />}
          <b>{shown ? text.tipHide : text.tipShow}</b>
        </button>
      )}
    </>
  );
}

/** Les objets que ce succès demande, sur la carte du jeu. */
export interface RowMap {
  left: number;
  open: boolean;
  onToggle: () => void;
  panel: ReactNode;
}

interface Props {
  a: Achievement;
  mark?: AchievementMark;
  todo: boolean;
  showTodo: boolean;
  steamGuides: boolean;
  actions?: RowActions;
  guideCount?: number;
  guides?: ReactNode;
  tip?: AchievementTip;
  tipChecked?: string;
  map?: RowMap;
}

function Details({ id, a, mark, steamGuides, actions, guides, tip, tipChecked = "" }: { id: string; a: Achievement; mark?: AchievementMark; steamGuides: boolean; actions: RowActions; guides?: ReactNode; tip?: AchievementTip; tipChecked?: string }) {
  const text = t.fiche.achievements;
  const [editing, setEditing] = useState(false);
  const secret = isSecret(a);
  const label = secret ? text.hidden : a.name;
  const goal = isGoal(a);
  return (
    <div className="ach__more" id={id}>
      {mark?.note && !editing && <p className="ach__note">{mark.note}</p>}
      {editing && (
        <InlineInput
          initial={mark?.note ?? ""}
          maxLength={NOTE_MAX}
          label={text.noteLabel(label)}
          placeholder={text.notePlaceholder}
          className="ach__input"
          onSubmit={actions.onNote}
          onDone={() => setEditing(false)}
        />
      )}
      <div className="ach__acts">
        <button type="button" className="ach__act" data-nav aria-label={text.noteLabel(label)} onClick={() => setEditing(true)}>
          {mark?.note ? text.noteEdit : text.noteAdd}
        </button>
        {!a.unlocked && (
          <button type="button" className="ach__act ach__act--toggle" data-nav aria-pressed={mark?.missable === true} title={text.missableHint} onClick={actions.onMissable}>
            {text.missable}
          </button>
        )}
        {!goal && steamGuides && (
          <button type="button" className="ach__act" data-nav aria-label={text.guideLabel(label)} title={text.guideLabel(label)} onClick={() => actions.onHelp("guides")}>
            {text.guide}
          </button>
        )}
        <button type="button" className="ach__act" data-nav aria-label={text.videoLabel(label)} title={text.videoLabel(label)} onClick={() => actions.onHelp("video")}>
          {text.video}
        </button>
        {!goal && !secret && actions.onWrite && (
          <button type="button" className="ach__act" data-nav aria-label={t.activity.hub.guides.writeFor(label)} onClick={actions.onWrite}>
            {t.activity.hub.guides.write}
          </button>
        )}
        {goal && actions.onRemove && (
          <button type="button" className="ach__act" data-nav aria-label={text.goalRemoveLabel(label)} onClick={actions.onRemove}>
            {text.goalRemove}
          </button>
        )}
      </div>
      {tip?.tip && !secret && (
        <p className="ach__sources">
          {text.tipChecked(tipChecked)}
          {tip.sources.map((name, i) => (
            <button key={name} type="button" className="ach__source" data-nav onClick={() => actions.onSource?.(i)}>
              {name}
            </button>
          ))}
        </p>
      )}
      {guides}
    </div>
  );
}

export function AchievementRow({ a, mark, todo, showTodo, steamGuides, actions, guideCount = 0, guides, tip, tipChecked, map }: Props) {
  const id = useId();
  const mapId = useId();
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const text = t.fiche.achievements;
  const secret = isSecret(a);
  const label = secret ? text.hidden : a.name;
  const percent = a.globalPercent !== null ? text.players(formatPercent(a.globalPercent), rarityStore(a.store)) : null;
  const when = a.unlockedAt ?? mark?.doneAt ?? null;
  const missable = mark?.missable === true || tip?.missable === true;
  const traits = a.unlocked || secret || isGoal(a) ? (missable && !a.unlocked ? (["missable"] as const) : []) : traitsOf(a, missable).filter((id) => id !== "missable" || missable || !tip);
  const risk = traits.find((id) => id === "missable");
  const tags = traits.filter((id) => id !== "missable");
  const byHand = a.store === "manual";
  return (
    <li className={`ach ${a.unlocked ? "is-unlocked" : ""} ${todo && !a.unlocked ? "is-todo" : ""}`}>
      {actions?.onDone && (
        <button type="button" role="checkbox" className="ach__check" data-nav aria-checked={a.unlocked} aria-label={text.check(label)} onClick={actions.onDone}>
          {a.unlocked && <CheckIcon />}
        </button>
      )}
      <AchievementIcon src={a.unlocked || showTodo ? (a.icon ?? a.iconGray) : a.iconGray} />
      <div className="ach__text">
        <span className="ach__name">{label}</span>
        <span className="ach__desc">{secret ? text.hiddenDesc : isGoal(a) ? text.goal : a.description}</span>
        {(tags.length > 0 || mark?.note || guideCount > 0) && (
          <span className="ach__tags">
            {tags.map((id) => (
              <span key={id} className="ach__tag">{text.traits[id]}</span>
            ))}
            {guideCount > 0 && <span className="ach__tag">{t.activity.hub.guides.count(guideCount)}</span>}
            {mark?.note && !open && <span className="ach__tag ach__tag--note">{mark.note}</span>}
          </span>
        )}
        {tip?.tip && !secret && !a.unlocked && <Tip tip={tip} label={label} />}
        {map && !secret && (
          <button type="button" className="ach__act ach__mapshow" data-nav aria-expanded={map.open} aria-controls={map.open ? mapId : undefined} onClick={map.onToggle}>
            {map.open ? t.fiche.map.close : map.left > 0 ? t.fiche.map.see(map.left) : t.fiche.map.review}
          </button>
        )}
        {secret && actions && (
          <button type="button" className="ach__veil" data-nav onClick={() => void actions.onReveal().then(() => more.current?.focus())}>
            <b>{text.reveal}</b>
          </button>
        )}
      </div>
      <span className="ach__side">
        {percent && <span>{percent}</span>}
        {risk && <span className="ach__risk">{missable ? text.missable : text.traits.missable}</span>}
        {a.unlocked && (
          <span className="ach__when" title={when ? formatDate(when) : undefined}>
            {byHand ? (when ? text.checkedAgo(relativeTime(when)) : text.checked) : when ? text.unlockedAgo(relativeTime(when)) : text.unlocked}
          </span>
        )}
        {actions && (
          <span className="ach__acts">
            {showTodo && !a.unlocked && (
              <button
                type="button"
                className="ach__act ach__act--toggle"
                data-nav
                aria-pressed={todo}
                aria-label={todo ? text.unmarkTodo(label) : text.markTodo(label)}
                onClick={actions.onTodo}
              >
                {text.todo}
              </button>
            )}
            <button ref={more} type="button" className="ach__act" data-nav aria-expanded={open} aria-controls={open ? id : undefined} aria-label={text.moreLabel(label)} onClick={() => setOpen((o) => !o)}>
              {open ? text.less : text.more}
            </button>
          </span>
        )}
      </span>
      {map?.open && !secret && <div className="ach__map" id={mapId}>{map.panel}</div>}
      {open && actions && <Details id={id} a={a} mark={mark} steamGuides={steamGuides} actions={actions} guides={guides} tip={tip} tipChecked={tipChecked} />}
    </li>
  );
}
