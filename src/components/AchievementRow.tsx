import { useId, useState, type ReactNode } from "react";
import { rarityStore } from "../lib/achievements";
import { difficultyOf, traitsOf } from "../lib/advice";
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
  onReveal: () => void;
  onDone?: () => void;
  onRemove?: () => void;
  onWrite?: () => void;
  onSource?: (source: number) => void;
}

/** L'astuce sans spoiler se lit tout de suite ; le reste attend un clic. */
function Tip({ tip, label, checked, onSource }: { tip: AchievementTip; label: string; checked: string; onSource?: (source: number) => void }) {
  const text = t.fiche.achievements;
  const [shown, setShown] = useState(false);
  return (
    <div className="ach__tip">
      <h5>{text.tip}</h5>
      <p className="ach__full">{tip.tip}</p>
      {tip.spoiler && (
        <button type="button" className="preview__veil" data-nav aria-expanded={shown} aria-label={shown ? text.tipHideLabel(label) : text.tipShowLabel(label)} onClick={() => setShown((s) => !s)}>
          <span>{text.tipSpoiler}</span>
          <b>{shown ? text.tipHide : text.tipShow}</b>
        </button>
      )}
      {tip.spoiler && shown && <p className="ach__full">{tip.spoiler}</p>}
      <p className="ach__sources">
        {text.tipChecked(checked)}
        {tip.sources.map((name, i) => (
          <button key={name} type="button" className="ach__source" data-nav onClick={() => onSource?.(i)}>
            {name}
          </button>
        ))}
      </p>
    </div>
  );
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
}

function Details({ id, a, mark, steamGuides, actions, guides, tip, tipChecked = "" }: { id: string; a: Achievement; mark?: AchievementMark; steamGuides: boolean; actions: RowActions; guides?: ReactNode; tip?: AchievementTip; tipChecked?: string }) {
  const text = t.fiche.achievements;
  const [editing, setEditing] = useState(false);
  const secret = isSecret(a);
  const label = secret ? text.hidden : a.name;
  const level = difficultyOf(a.globalPercent);
  const goal = isGoal(a);
  return (
    <div className="ach__more" id={id}>
      {!secret && a.description && <p className="ach__full">{a.description}</p>}
      {level && a.globalPercent !== null && !a.unlocked && <p className="achs__note">{text.levelFrom(text.levels[level], formatPercent(a.globalPercent))}</p>}
      {tip?.tip && !secret && <Tip tip={tip} label={label} checked={tipChecked} onSource={actions.onSource} />}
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
        {secret && (
          <button type="button" className="ach__act" data-nav onClick={actions.onReveal}>
            {text.reveal}
          </button>
        )}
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
      {guides}
    </div>
  );
}

export function AchievementRow({ a, mark, todo, showTodo, steamGuides, actions, guideCount = 0, guides, tip, tipChecked }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const text = t.fiche.achievements;
  const secret = isSecret(a);
  const label = secret ? text.hidden : a.name;
  const percent = a.globalPercent !== null ? text.players(formatPercent(a.globalPercent), rarityStore(a.store)) : null;
  const when = a.unlockedAt ?? mark?.doneAt ?? null;
  const missable = mark?.missable === true || tip?.missable === true;
  const traits = a.unlocked || secret || isGoal(a) ? (missable && !a.unlocked ? (["missable"] as const) : []) : traitsOf(a, missable).filter((id) => id !== "missable" || missable || !tip);
  const byHand = a.store === "manual";
  return (
    <li className={`ach ${a.unlocked ? "is-unlocked" : ""} ${todo && !a.unlocked ? "is-todo" : ""}`}>
      {actions?.onDone && (
        <button type="button" role="checkbox" className="ach__check" data-nav aria-checked={a.unlocked} aria-label={text.check(label)} onClick={actions.onDone}>
          {a.unlocked && <CheckIcon />}
        </button>
      )}
      <AchievementIcon src={a.unlocked ? a.icon : a.iconGray} />
      <span className="ach__text">
        <span className="ach__name">{label}</span>
        <span className="ach__desc">{secret ? text.hiddenDesc : isGoal(a) ? text.goal : a.description}</span>
        {(traits.length > 0 || mark?.note || guideCount > 0 || (tip?.tip && !secret && !a.unlocked)) && (
          <span className="ach__tags">
            {traits.map((id) => (
              <span key={id} className={`ach__tag ach__tag--${id}`}>{id === "missable" && missable ? text.missable : text.traits[id]}</span>
            ))}
            {tip?.tip && !secret && !a.unlocked && <span className="ach__tag">{text.tip}</span>}
            {guideCount > 0 && <span className="ach__tag">{t.activity.hub.guides.count(guideCount)}</span>}
            {mark?.note && !open && <span className="ach__tag ach__tag--note">{mark.note}</span>}
          </span>
        )}
      </span>
      <span className="ach__side">
        {percent && <span>{percent}</span>}
        {a.unlocked && (
          <span className="ach__when" title={when ? formatDate(when) : undefined}>
            {byHand ? (when ? text.checkedAgo(relativeTime(when)) : text.checked) : when ? text.unlockedAgo(relativeTime(when)) : text.unlocked}
          </span>
        )}
      </span>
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
          <button type="button" className="ach__act" data-nav aria-expanded={open} aria-controls={open ? id : undefined} aria-label={text.moreLabel(label)} onClick={() => setOpen((o) => !o)}>
            {open ? text.less : text.more}
          </button>
        </span>
      )}
      {open && actions && <Details id={id} a={a} mark={mark} steamGuides={steamGuides} actions={actions} guides={guides} tip={tip} tipChecked={tipChecked} />}
    </li>
  );
}
