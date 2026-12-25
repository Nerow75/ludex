import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  GUIDE_REASONS,
  hubDeleteGuide,
  hubEditGuide,
  hubGameGuides,
  hubMyGuides,
  hubReportGuide,
  hubVoteGuide,
  hubWriteGuide,
  loadHub,
  type Achievement,
  type Game,
  type GuideReason,
  type PlayerGuide,
} from "../lib/api";
import { formatNumber, lang, t } from "../lib/i18n";
import { GUIDE_BODY_MAX, GUIDE_TITLE_MAX, guideReady, guideTopics, isSpoiler, putGuide, sendsTitleOnOpen, sortGuides } from "../lib/playerGuides";
import { Sheet } from "./HubView";

const FIRST = 4;

type Writing = { guide: PlayerGuide } | { achievement: string | null };

export interface SharedGuides {
  available: boolean;
  canWrite: boolean;
  state: "waiting" | "loading" | "ready";
  error: string | null;
  guides: PlayerGuide[];
  writing: Writing | null;
  load: () => void;
  write: (achievement: string | null) => void;
  edit: (guide: PlayerGuide) => void;
  stop: () => void;
  put: (guide: PlayerGuide) => void;
  drop: (id: string) => void;
}

function useGuides(read: () => Promise<PlayerGuide[]>) {
  const [state, setState] = useState<SharedGuides["state"]>("waiting");
  const [error, setError] = useState<string | null>(null);
  const [guides, setGuides] = useState<PlayerGuide[]>([]);
  const [writing, setWriting] = useState<Writing | null>(null);
  const load = useCallback(() => {
    setState("loading");
    setError(null);
    read()
      .then((list) => {
        setGuides(sortGuides(list, lang()));
        setState("ready");
      })
      .catch((e) => {
        setError(String(e));
        setState("waiting");
      });
  }, [read]);
  return {
    state,
    error,
    guides,
    writing,
    load,
    write: (achievement: string | null) => setWriting({ achievement }),
    edit: (guide: PlayerGuide) => setWriting({ guide }),
    stop: () => setWriting(null),
    put: (guide: PlayerGuide) => setGuides((all) => putGuide(all, guide)),
    drop: (id: string) => setGuides((all) => all.filter((g) => g.id !== id)),
  };
}

export function usePlayerGuides(game: Game, enabled: boolean): SharedGuides {
  const [access, setAccess] = useState({ available: false, canWrite: false });
  const { id, platform } = game;
  const shared = useGuides(useCallback(() => hubGameGuides(id), [id]));
  const { load } = shared;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadHub()
      .then((hub) => {
        if (!alive || !hub.available) return;
        setAccess({ available: true, canWrite: hub.signedIn && !hub.snapshot?.me.suspension });
        if (hub.signedIn && sendsTitleOnOpen({ platform })) load();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, platform, load]);

  return { ...shared, ...access };
}

export function PlayerGuides({ game, shared, list }: { game: Game; shared: SharedGuides; list: readonly Achievement[] }) {
  const [all, setAll] = useState(false);
  const tx = t.activity.hub.guides;
  if (!shared.available) return null;
  const { guides, state, canWrite } = shared;
  const rows = all ? guides : guides.slice(0, FIRST);
  return (
    <section className="guides" aria-labelledby={`pguides-${game.id}`}>
      <div className="guides__head">
        <h4 id={`pguides-${game.id}`}>{tx.title}</h4>
        <span className="guides__links">
          {state === "waiting" && <button type="button" className="btn-ghost" data-nav onClick={shared.load}>{shared.error ? t.activity.hub.retry : tx.show}</button>}
          {canWrite && <button type="button" className="btn-ghost" data-nav onClick={() => shared.write(null)}>{tx.write}</button>}
        </span>
      </div>
      {shared.error && <p className="achs__note achs__note--warn" role="alert">{shared.error}</p>}
      {state === "waiting" && !shared.error && <p className="guides__note">{tx.showNote(game.title)}</p>}
      {state === "loading" && guides.length === 0 && <p className="achs__note" role="status">{tx.loading}</p>}
      {state === "ready" && guides.length === 0 && <p className="achs__note">{canWrite ? tx.none : tx.noneSigned}</p>}
      {guides.length > 0 && <GuideCards guides={rows} shared={shared} list={list} />}
      {guides.length > rows.length && (
        <div className="ach__acts">
          <button type="button" className="ach__act" data-nav onClick={() => setAll(true)}>{tx.all(guides.length)}</button>
        </div>
      )}
      {!canWrite && state === "ready" && <p className="guides__note">{tx.signUp}</p>}
      {shared.writing && <GuideForm writing={shared.writing} game={game} topics={guideTopics(list)} onClose={shared.stop} onDone={shared.put} />}
    </section>
  );
}

export function MyGuides({ disabled }: { disabled: boolean }) {
  const shared = useGuides(hubMyGuides);
  const tx = t.activity.hub.guides;
  const { load } = shared;
  useEffect(load, [load]);
  const access = { ...shared, available: true, canWrite: !disabled };
  return (
    <section className="hub__tiles" aria-label={tx.mine}>
      <h3>{tx.mine}</h3>
      {shared.error && <p className="friends__note" role="status">{shared.error}</p>}
      {shared.state === "ready" && shared.guides.length === 0 && <p className="friends__note">{tx.mineHelp}</p>}
      {shared.guides.length > 0 && <GuideCards guides={shared.guides} shared={access} list={[]} withGame />}
      {shared.writing && <GuideForm writing={shared.writing} game={null} topics={[]} onClose={shared.stop} onDone={shared.put} />}
    </section>
  );
}

interface CardsProps {
  guides: readonly PlayerGuide[];
  shared: SharedGuides;
  list: readonly Achievement[];
  withGame?: boolean;
  inRow?: boolean;
}

export function GuideCards({ guides, shared, list, withGame = false, inRow = false }: CardsProps) {
  return (
    <ul className="pguides">
      {guides.map((g) => (
        <GuideCard key={g.id} guide={g} shared={shared} spoiler={isSpoiler(g, list)} withGame={withGame} inRow={inRow} />
      ))}
    </ul>
  );
}

function GuideCard({ guide: g, shared, spoiler, withGame, inRow }: { guide: PlayerGuide; shared: SharedGuides; spoiler: boolean; withGame: boolean; inRow: boolean }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<"report" | "delete" | null>(null);
  const [reason, setReason] = useState<GuideReason>("copied");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const hub = t.activity.hub;
  const tx = hub.guides;
  const about = spoiler ? tx.spoiler : g.achievementName && !inRow ? tx.about(g.achievementName) : null;
  const meta = [withGame && g.game, g.mine ? !withGame && tx.byYou : tx.by(g.author), about, g.useful > 0 && tx.usefulTo(g.useful)].filter(Boolean).join(" · ");

  const run = (task: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    task()
      .then((text) => {
        if (text) setMsg({ text, error: false });
        setAsking(null);
      })
      .catch((e) => setMsg({ text: String(e), error: true }))
      .finally(() => setBusy(false));
  };
  const vote = () => run(async () => shared.put(await hubVoteGuide(g.id, !g.voted)));
  const remove = () => run(async () => {
    await hubDeleteGuide(g.id);
    shared.drop(g.id);
  });
  const report = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await hubReportGuide(g.id, reason, "");
      return tx.reported;
    });
  };

  return (
    <li className="pguide">
      <button type="button" className="pguide__head" data-nav aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="pguide__title">{spoiler && !open ? tx.spoiler : g.title}</span>
        <span className="guides__meta">{meta}</span>
      </button>
      {open && (
        <div className="pguide__more">
          <p className="pguide__body">{g.body}</p>
          {g.mine && g.removedReason && <p className="achs__note achs__note--warn">{tx.removed(g.removedReason)}</p>}
          {g.mine && g.hidden && !g.removedReason && <p className="achs__note achs__note--warn">{tx.hidden}</p>}
          {asking === "report" && (
            <form className="ach__acts" onSubmit={report}>
              <select className="pick" data-nav-pad aria-label={hub.reasonLabel} value={reason} onChange={(e) => setReason(e.target.value as GuideReason)}>
                {GUIDE_REASONS.map((r) => <option key={r} value={r}>{tx.reasons[r]}</option>)}
              </select>
              <button type="submit" className="ach__act" data-nav disabled={busy}>{hub.send}</button>
              <button type="button" className="ach__act" data-nav onClick={() => setAsking(null)}>{hub.cancel}</button>
            </form>
          )}
          {asking === "delete" && (
            <div className="ach__acts">
              <span className="achs__note" role="alert">{tx.removeConfirm}</span>
              <button type="button" className="ach__act" data-nav disabled={busy} onClick={remove}>{tx.remove}</button>
              <button type="button" className="ach__act" data-nav onClick={() => setAsking(null)}>{hub.cancel}</button>
            </div>
          )}
          {asking === null && shared.canWrite && (
            <div className="ach__acts">
              {g.mine ? (
                <>
                  <button type="button" className="ach__act" data-nav onClick={() => shared.edit(g)}>{tx.edit}</button>
                  <button type="button" className="ach__act" data-nav onClick={() => setAsking("delete")}>{tx.remove}</button>
                </>
              ) : (
                <>
                  <button type="button" className="ach__act ach__act--toggle" data-nav aria-pressed={g.voted} disabled={busy} onClick={vote}>{tx.useful}</button>
                  <button type="button" className="ach__act" data-nav onClick={() => setAsking("report")}>{tx.report}</button>
                </>
              )}
            </div>
          )}
          <p className={msg ? `achs__note ${msg.error ? "achs__note--warn" : ""}` : "sr-only"} role="status">{msg?.text}</p>
        </div>
      )}
    </li>
  );
}

function GuideForm({ writing, game, topics, onClose, onDone }: { writing: Writing; game: Game | null; topics: readonly Achievement[]; onClose: () => void; onDone: (guide: PlayerGuide) => void }) {
  const old = "guide" in writing ? writing.guide : null;
  const [topic, setTopic] = useState("achievement" in writing ? (writing.achievement ?? "") : "");
  const [title, setTitle] = useState(old?.title ?? "");
  const [body, setBody] = useState(old?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.activity.hub.guides;
  const name = old?.game ?? game?.title ?? "";
  const ready = guideReady(title, body);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    (old ? hubEditGuide(old.id, title, body) : hubWriteGuide(game!.id, topic || null, title, body))
      .then((guide) => {
        onDone(guide);
        onClose();
      })
      .catch((err) => {
        setError(String(err));
        setBusy(false);
      });
  };

  return (
    <Sheet id="guide-form" title={old ? tx.editTitle : tx.newTitle(name)} onClose={onClose}>
      <form className="pcard" onSubmit={submit}>
        {!old && topics.length > 0 && (
          <label className="pcard__name">
            <span>{tx.topic}</span>
            <select className="pick" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">{tx.whole}</option>
              {topics.map((a) => <option key={a.apiName} value={a.apiName}>{a.name}</option>)}
            </select>
          </label>
        )}
        <label className="pcard__name">
          <span>{tx.name}</span>
          <input className="inline-input" value={title} maxLength={GUIDE_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </label>
        <label className="pcard__name">
          <span>{tx.body}</span>
          <textarea className="inline-input hub__text pguide__write" value={body} maxLength={GUIDE_BODY_MAX} placeholder={tx.bodyHint} onChange={(e) => setBody(e.target.value)} />
          <small>{tx.left(formatNumber(body.length), formatNumber(GUIDE_BODY_MAX))}</small>
        </label>
        <p className="friends__note">{tx.rule}</p>
        <p className="friends__note">{tx.sent(name)}</p>
        <div className="friends__acts">
          <button type="submit" className="btn-ghost set__small is-primary" disabled={busy || !ready}>{old ? tx.save : tx.publish}</button>
        </div>
      </form>
      <p className="set__msg is-error" role="alert">{error}</p>
    </Sheet>
  );
}
