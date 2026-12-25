import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { editSession, PLATFORM_LABEL, setPlaytime, type CorrectedPlaytime, type Game, type PastSession } from "../lib/api";
import { formatDate, formatDateTime, formatDuration, formatPlaytime } from "../lib/format";
import { t } from "../lib/i18n";
import { ludexCounts, onlyDigits, sessionSecs, stepTime, timeFields, totalMinutes, type TimeFields } from "../lib/playtime";
import { PencilIcon } from "./Icons";
import { markFocus, restoreFocus, type FocusMark } from "./focus";

const SHOWN = 50;
const TOTAL = "total";

interface FormProps {
  label: string;
  minutes: number;
  maxHours: number;
  busy: boolean;
  read: (fields: TimeFields) => number | null;
  onSave: (value: number) => void;
  onCancel: () => void;
  children?: ReactNode;
}

function TimeForm({ label, minutes, maxHours, busy, read, onSave, onCancel, children }: FormProps) {
  const text = t.fiche.sessions;
  const [fields, setFields] = useState(() => timeFields(minutes));
  const value = read(fields);
  const save = () => value !== null && !busy && onSave(value);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (!(e.target instanceof HTMLInputElement)) return;
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };
  const input = (key: keyof TimeFields, name: string, max: number) => (
    <label className="time-form__field">
      <input
        className="inline-input time-form__input"
        data-nav-pad
        inputMode="numeric"
        maxLength={max}
        value={fields[key]}
        autoFocus={key === "hours"}
        onFocus={(e) => e.currentTarget.select()}
        aria-label={`${label}, ${name}`}
        aria-invalid={value === null}
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          setFields(stepTime(fields, key, e.key === "ArrowUp" ? 1 : -1));
        }}
        onChange={(e) => setFields({ ...fields, [key]: onlyDigits(e.target.value) })}
      />
      <span aria-hidden="true">{key === "hours" ? text.hoursShort : text.minutesShort}</span>
    </label>
  );
  return (
    <div className="time-form" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {input("hours", text.hours, maxHours)}
      {input("minutes", text.minutes, 2)}
      <button type="button" className="btn-ghost" data-nav disabled={value === null || busy} onClick={save}>{text.save}</button>
      <button type="button" className="btn-ghost" data-nav onClick={onCancel}>{text.cancel}</button>
      {children}
    </div>
  );
}

interface Props {
  game: Game;
  history: PastSession[] | null;
  onCorrected: (result: CorrectedPlaytime) => void;
}

export function SessionsPanel({ game, history, onCorrected }: Props) {
  const text = t.fiche.sessions;
  const [editing, setEditing] = useState<string | null>(null);
  const opener = useRef<FocusMark>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => {
    if (editing === null) restoreFocus(opener.current);
  }, [editing]);
  if (!history) return <p className="fiche__note">{text.loading}</p>;

  const total = history.reduce((n, s) => n + s.secs, 0);
  const counted = ludexCounts(game);
  const open = (key: string) => {
    opener.current = markFocus();
    setMessage(null);
    setEditing(key);
  };
  const close = () => setEditing(null);
  const correct = async (job: Promise<CorrectedPlaytime>, done: string) => {
    setBusy(true);
    try {
      onCorrected(await job);
      setMessage({ text: done });
      close();
    } catch (e) {
      setMessage({ text: String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sessions-panel">
      {counted && (
        <div className="sessions__total">
          <span className="fiche__label">{text.total}</span>
          {editing === TOTAL ? (
            <TimeForm
              label={text.total}
              minutes={game.playtimeMinutes ?? 0}
              maxHours={6}
              busy={busy}
              read={totalMinutes}
              onSave={(minutes) => void correct(setPlaytime(game.id, minutes), text.totalSaved)}
              onCancel={close}
            >
              <p className="fiche__note time-form__note">{text.totalHint}</p>
            </TimeForm>
          ) : (
            <>
              <strong>{formatPlaytime(game.playtimeMinutes)}</strong>
              <button type="button" className="btn-ghost" data-nav onClick={() => open(TOTAL)}>{text.fixTotal}</button>
            </>
          )}
        </div>
      )}
      <p className="fiche__note">{history.length ? text.summary(history.length, formatDuration(total)) : text.none}</p>
      <p className={message?.error ? "saves__msg is-error" : "saves__msg"} role="status">{message?.text}</p>
      {history.length > 0 && (
        <ol className="sessions" aria-label={text.label(game.title)}>
          {history.slice(0, SHOWN).map((s) => {
            const key = String(s.start);
            const when = s.merged ? text.merged(formatDate(s.start)) : formatDateTime(s.start);
            return (
              <li key={key} className="sessions__row" title={s.launcher ? t.fiche.session.observed(PLATFORM_LABEL[game.platform]) : undefined}>
                <span>{when}</span>
                {editing === key ? (
                  <TimeForm
                    label={text.duration(when)}
                    minutes={s.secs / 60}
                    maxHours={2}
                    busy={busy}
                    read={(fields) => sessionSecs(fields, s.secs)}
                    onSave={(secs) => void correct(editSession(game.id, s.start, secs), text.fixed)}
                    onCancel={close}
                  >
                    <button type="button" className="btn-ghost btn-ghost--danger" data-nav disabled={busy} onClick={() => void correct(editSession(game.id, s.start, null), text.removed)}>{text.remove}</button>
                    <p className="fiche__note time-form__note">{s.launcher ? text.launcherHint(PLATFORM_LABEL[game.platform]) : text.fixHint}</p>
                  </TimeForm>
                ) : (
                  <>
                    <span className="sessions__secs">{formatDuration(s.secs)}</span>
                    <button type="button" className="btn-icon btn-icon--small sessions__fix" data-nav aria-label={text.fix(when)} title={text.fixTitle} onClick={() => open(key)}>
                      <PencilIcon />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {history.length > SHOWN && <p className="fiche__note">{text.older(history.length - SHOWN)}</p>}
    </div>
  );
}
