import { useEffect, useState } from "react";
import { journal, type Achievement, type Game, type ResumeEntry, type Screenshot } from "../lib/api";
import { formatDateTime, relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { lastUnlocks } from "../lib/resume";
import { AchievementIcon } from "./AchievementRow";
import { markFocus, restoreFocus, type FocusMark } from "./focus";
import { NoteIcon } from "./Icons";
import { ResumeField } from "./ResumeField";
import { ScreenshotViewer, ShotTile } from "./ScreenshotViewer";

interface Props {
  game: Game;
  playing: boolean;
  shots: Screenshot[] | null;
  onWrite: (game: Game, at: number | null, text: string) => Promise<boolean>;
  onQuiet: (game: Game, value: boolean) => void;
  onAchievements: () => void;
}

function useLastUnlocks(game: Game, playing: boolean): Achievement[] {
  const [found, setFound] = useState<{ id: string; list: Achievement[] } | null>(null);
  const a = game.achievements;
  const unlocked = a && a.store !== "manual" ? a.unlocked : 0;
  useEffect(() => {
    if (!unlocked) return;
    let alive = true;
    journal(null, game.id)
      .then((page) => alive && setFound({ id: game.id, list: lastUnlocks(page.days, game.id) }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [game.id, playing, unlocked]);
  return unlocked && found?.id === game.id ? found.list : [];
}

export function ResumePanel({ game, playing, shots, onWrite, onQuiet, onAchievements }: Props) {
  const text = t.fiche.resume;
  const [editing, setEditing] = useState<{ entry: ResumeEntry | null; opener: FocusMark } | null>(null);
  const [past, setPast] = useState(false);
  const [viewed, setViewed] = useState<number | null>(null);
  const unlocks = useLastUnlocks(game, playing);
  const images = (shots ?? []).filter((s) => !s.video);
  const entries = game.resume?.entries ?? [];
  const [latest, ...older] = entries;
  const edit = (entry: ResumeEntry | null) => setEditing({ entry, opener: markFocus() });
  const close = () => {
    restoreFocus(editing?.opener ?? null);
    setEditing(null);
  };
  const save = (value: string) => {
    void onWrite(game, editing?.entry?.at ?? null, value).then((saved) => saved && close());
  };
  return (
    <section className="pickup" data-nav-zone="pickup" aria-labelledby="pickup-title">
      <div className="pickup__note">
        <p className="pickup__head">
          <span id="pickup-title" role="heading" aria-level={3}>{text.title}</span>
          {latest && !editing && <span title={formatDateTime(latest.at)}>{relativeTime(latest.at)}</span>}
        </p>
        {editing ? (
          <ResumeField key={editing.entry?.at ?? 0} focus initial={editing.entry?.text} label={text.fieldLabel(game.title)} cancel={text.cancel} onSave={save} onCancel={close} />
        ) : (
          <>
            {latest ? <p className="pickup__text">{latest.text}</p> : <p className="pickup__empty">{text.empty}</p>}
            <div className="resume-acts">
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => edit(null)}><NoteIcon /> {latest ? text.again : text.add}</button>
              {latest && <button type="button" className="fiche__link" data-nav onClick={() => edit(latest)}>{text.edit}</button>}
              {older.length > 0 && <button type="button" className="fiche__link" data-nav aria-expanded={past} onClick={() => setPast(!past)}>{text.older(older.length)}</button>}
              {game.resume?.quiet && <button type="button" className="fiche__link" data-nav onClick={() => onQuiet(game, false)}>{text.askAgain}</button>}
            </div>
          </>
        )}
      </div>
      {images.length > 0 && (
        <div className="pickup__shot">
          <ShotTile shot={images[0]} nav label={text.shot(game.title)} onOpen={() => setViewed(0)} />
        </div>
      )}
      {unlocks.length > 0 && (
        <button type="button" className="pickup__unlocks" data-nav aria-label={text.unlocks(unlocks.map((a) => a.name).join(", "))} onClick={onAchievements}>
          {unlocks.map((a) => (
            <span key={a.apiName} title={a.unlockedAt ? `${a.name}\n${relativeTime(a.unlockedAt)}` : a.name}>
              <AchievementIcon src={a.icon} />
              <span>{a.name}</span>
            </span>
          ))}
        </button>
      )}
      {past && older.length > 0 && (
        <ol className="pickup__past" aria-label={text.pastLabel(game.title)}>
          {older.map((e) => (
            <li key={e.at}>
              <span title={formatDateTime(e.at)}>{relativeTime(e.at)}</span>
              <p>{e.text}</p>
              <button type="button" className="fiche__link" data-nav aria-label={text.removeLabel(relativeTime(e.at))} onClick={() => void onWrite(game, e.at, "")}>{text.remove}</button>
            </li>
          ))}
        </ol>
      )}
      {viewed !== null && viewed < images.length && (
        <ScreenshotViewer shots={images} index={viewed} title={game.title} onIndex={setViewed} onClose={() => setViewed(null)} />
      )}
    </section>
  );
}
