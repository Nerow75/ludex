import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  hubFriendReviews,
  hubGameReviews,
  hubMemberReviews,
  hubReportReview,
  hubVoteReview,
  hubWithdrawReview,
  loadHub,
  type Game,
  type GameReviews,
  type MemberReviews,
  type PlayerReview,
  type ReviewReason,
} from "../lib/api";
import { formatPlaytime } from "../lib/format";
import { formatNumber, lang, t } from "../lib/i18n";
import { remember, remembered } from "../lib/library";
import { sendsTitleOnOpen } from "../lib/playerGuides";
import { bodyVeil, friendsAverage, isFinished, putReview, reportReasons, scoreGap, sortPlayerReviews, SPOILER_GUARDS, type SpoilerGuard } from "../lib/playerReviews";
import { CRITERION_LABEL, formatScore, ratedCriteria, scoreOf, verdictOf } from "../lib/review";

const FIRST = 4;
const FIRST_IN_HUB = 3;
const FRESH = 10 * 60 * 1000;
const EVENT = "ludex:reviews";
const GUARD_EVENT = "ludex:spoiler-guard";

const kept = new Map<string, { at: number; found: GameReviews }>();

export function forgetReviews() {
  kept.clear();
  window.dispatchEvent(new Event(EVENT));
}

function useChanged(run: () => void) {
  useEffect(() => {
    window.addEventListener(EVENT, run);
    return () => window.removeEventListener(EVENT, run);
  }, [run]);
}

function useGuard(): [SpoilerGuard, (guard: SpoilerGuard) => void] {
  const read = () => remembered<SpoilerGuard>("spoilerGuard", SPOILER_GUARDS, "marked");
  const [guard, setGuard] = useState(read);
  useEffect(() => {
    const again = () => setGuard(read());
    window.addEventListener(GUARD_EVENT, again);
    return () => window.removeEventListener(GUARD_EVENT, again);
  }, []);
  return [
    guard,
    (next) => {
      remember("spoilerGuard", next);
      window.dispatchEvent(new Event(GUARD_EVENT));
    },
  ];
}

function GuardButton({ guard, onGuard }: { guard: SpoilerGuard; onGuard: (guard: SpoilerGuard) => void }) {
  const tx = t.review.players;
  const on = guard === "all";
  return (
    <button type="button" className="ach__act ach__act--toggle" data-nav aria-pressed={on} title={tx.guardHelp} onClick={() => onGuard(on ? "marked" : "all")}>
      {tx.guard}
    </button>
  );
}

export function PlayerReviews({ game, onReview }: { game: Game; onReview: (game: Game) => void }) {
  const { id, platform } = game;
  const [access, setAccess] = useState({ available: false, canWrite: false });
  const [found, setFound] = useState<GameReviews | null>(() => kept.get(id)?.found ?? null);
  const [state, setState] = useState<"waiting" | "loading" | "ready">(found ? "ready" : "waiting");
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [guard, setGuard] = useGuard();
  const tx = t.review.players;

  const load = useCallback(() => {
    const old = kept.get(id);
    if (old && Date.now() - old.at < FRESH) {
      setFound(old.found);
      setState("ready");
      return;
    }
    setState("loading");
    setError(null);
    hubGameReviews(id)
      .then((next) => {
        const sorted = { ...next, reviews: sortPlayerReviews(next.reviews, lang()) };
        kept.set(id, { at: Date.now(), found: sorted });
        setFound(sorted);
        setState("ready");
      })
      .catch((e) => {
        setError(String(e));
        setState("waiting");
      });
  }, [id]);

  useEffect(() => {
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
  }, [platform, load]);
  useChanged(load);

  if (!access.available) return null;
  const reviews = found?.reviews ?? [];
  const rows = all ? reviews : reviews.slice(0, FIRST);
  const change = (next: PlayerReview | null, old: string) => {
    if (!found) return;
    const changed = { ...found, reviews: next ? putReview(reviews, next) : reviews.filter((r) => r.id !== old) };
    kept.set(id, { at: kept.get(id)?.at ?? 0, found: changed });
    setFound(changed);
  };

  return (
    <section className="previews" aria-labelledby={`previews-${id}`}>
      <div className="previews__head">
        <p className="fiche__label" role="heading" aria-level={3} id={`previews-${id}`}>{tx.title}</p>
        {state === "waiting" && <button type="button" className="ach__act" data-nav onClick={load}>{error ? tx.retry : tx.show}</button>}
        {reviews.some((r) => !r.mine && (r.body || r.spoiler)) && !isFinished(game) && <GuardButton guard={guard} onGuard={setGuard} />}
      </div>
      {error && <p className="achs__note achs__note--warn" role="alert">{error}</p>}
      {state === "waiting" && !error && <p className="guides__note">{tx.showNote(game.title)}</p>}
      {state === "loading" && !found && <p className="achs__note" role="status">{tx.loading}</p>}
      {found && reviews.length === 0 && <p className="achs__note">{access.canWrite ? tx.none : tx.noneSigned}</p>}
      {found && found.average !== null && <Average found={found} average={found.average} mine={scoreOf(game)} />}
      {rows.length > 0 && (
        <ul className="previews__list">
          {rows.map((r) => (
            <ReviewCard key={r.id} review={r} guard={guard} finished={isFinished(game)} canAct={access.canWrite} onChange={change} onEdit={() => onReview(game)} />
          ))}
        </ul>
      )}
      {reviews.length > rows.length && <button type="button" className="ach__act previews__more" data-nav onClick={() => setAll(true)}>{tx.all(reviews.length)}</button>}
      {found && !access.canWrite && <p className="guides__note">{tx.signUp}</p>}
    </section>
  );
}

function Average({ found, average, mine }: { found: GameReviews; average: number; mine: number | null }) {
  const tx = t.review.players;
  const friends = friendsAverage(found);
  const gap = scoreGap(mine, average);
  const gapText = gap === null ? null : gap === 0 ? tx.same : (gap > 0 ? tx.above : tx.below)(formatScore(Math.abs(gap)));
  const beside = [friends && tx.friends(formatScore(friends.score), friends.count), gapText].filter(Boolean);
  const criteria = ratedCriteria(found.scores);
  return (
    <div className="previews__sum">
      <div>
        <p className="review__score" role="img" aria-label={tx.averageOf(formatScore(average), found.count)}>
          <b>{formatScore(average)}</b>
          <span>{t.review.outOf}</span>
          <strong>{verdictOf(average)}</strong>
        </p>
        <p className="guides__meta">{[tx.count(found.count), ...beside].join(" · ")}</p>
      </div>
      {criteria.length > 0 && (
        <div className="previews__bars">
          {criteria.map(({ criterion, score }) => (
            <div className="lifespan__row" key={criterion}>
              <span className="lifespan__label">{CRITERION_LABEL[criterion]}</span>
              <span className="lifespan__track" aria-hidden="true"><span className="lifespan__fill" style={{ width: `${score}%` }} /></span>
              <span className="lifespan__value">{formatScore(score)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface CardProps {
  review: PlayerReview;
  guard: SpoilerGuard;
  finished: boolean;
  canAct: boolean;
  onChange: (next: PlayerReview | null, id: string) => void;
  onEdit?: () => void;
  onGame?: () => void;
  withGame?: boolean;
  withAuthor?: boolean;
}

export function ReviewCard({ review: r, guard, finished, canAct, onChange, onEdit, onGame, withGame = false, withAuthor = true }: CardProps) {
  const reasons = reportReasons(r, withGame);
  const [read, setRead] = useState(false);
  const [spoiled, setSpoiled] = useState(false);
  const [asking, setAsking] = useState<"report" | "withdraw" | null>(null);
  const [reason, setReason] = useState<ReviewReason>(reasons[0] ?? "other");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const tx = t.review.players;
  const hub = t.activity.hub;
  const veil = r.body && !read ? bodyVeil(r, guard, finished) : null;
  const author = r.mine ? tx.you : r.author;
  const meta = [
    r.mine ? (r.audience === "friends" ? tx.forFriends : tx.forEveryone) : r.friend && !withGame && tx.friend,
    r.minutes ? tx.played(formatPlaytime(r.minutes)) : null,
    r.finished && tx.finished,
  ].filter(Boolean);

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
  const vote = () => run(async () => onChange(await hubVoteReview(r.id, !r.voted), r.id));
  const withdraw = () => run(async () => {
    await hubWithdrawReview(r.id);
    forgetReviews();
    onChange(null, r.id);
  });
  const report = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await hubReportReview(r.id, reason, "");
      if (reason === "spoiler") {
        setRead(false);
        onChange({ ...r, bodySpoiler: true }, r.id);
      }
      return tx.reported;
    });
  };

  return (
    <li className="preview">
      <span className="preview__score" role="img" aria-label={tx.scoreOf(author, formatScore(r.overall))} title={verdictOf(r.overall)}>{formatScore(r.overall)}</span>
      <div className="preview__main">
        {withGame && (onGame ? <button type="button" className="preview__game" data-nav aria-label={tx.openGame(r.game)} onClick={onGame}>{r.game}</button> : <span className="preview__game">{r.game}</span>)}
        <p className="preview__who">
          {withAuthor && <b>{author}</b>}
          {meta.length > 0 && <span className="guides__meta">{meta.join(" · ")}</span>}
        </p>
        {veil && (
          <button type="button" className="preview__veil" data-nav onClick={() => setRead(true)}>
            <span>{tx.veiled[veil]}</span>
            <b>{tx.reveal}</b>
          </button>
        )}
        {r.body && !veil && <p className="preview__body">{r.body}</p>}
        {r.spoiler && (
          <>
            <button type="button" className="preview__veil" data-nav aria-expanded={spoiled} onClick={() => setSpoiled((s) => !s)}>
              <span>{tx.spoiler}</span>
              <b>{spoiled ? tx.hideSpoiler : tx.revealSpoiler}</b>
            </button>
            {spoiled && <p className="preview__body">{r.spoiler}</p>}
          </>
        )}
        {r.hidden && !r.mine && <p className="guides__note">{tx.masked}</p>}
        {r.mine && r.hidden && <p className="achs__note achs__note--warn">{r.removedReason ? tx.removed(r.removedReason) : tx.hidden}</p>}
        {r.mine && r.bodySpoiler && !r.hidden && <p className="guides__note">{tx.marked}</p>}
        {asking === "report" && (
          <form className="ach__acts" onSubmit={report}>
            <select className="pick" data-nav-pad aria-label={hub.reasonLabel} value={reason} onChange={(e) => setReason(e.target.value as ReviewReason)}>
              {reasons.map((x) => <option key={x} value={x}>{tx.reasons[x]}</option>)}
            </select>
            <button type="submit" className="ach__act" data-nav disabled={busy}>{hub.send}</button>
            <button type="button" className="ach__act" data-nav onClick={() => setAsking(null)}>{hub.cancel}</button>
          </form>
        )}
        {asking === "withdraw" && (
          <div className="ach__acts">
            <span className="achs__note" role="alert">{tx.withdrawConfirm}</span>
            <button type="button" className="ach__act" data-nav disabled={busy} onClick={withdraw}>{tx.withdraw}</button>
            <button type="button" className="ach__act" data-nav onClick={() => setAsking(null)}>{hub.cancel}</button>
          </div>
        )}
        {asking === null && canAct && (
          <div className="ach__acts">
            {r.mine ? (
              <>
                {onEdit && <button type="button" className="ach__act" data-nav onClick={onEdit}>{tx.edit}</button>}
                <button type="button" className="ach__act" data-nav onClick={() => setAsking("withdraw")}>{tx.withdraw}</button>
              </>
            ) : (
              <>
                <button type="button" className="ach__act ach__act--toggle" data-nav aria-pressed={r.voted} disabled={busy} onClick={vote}>{r.useful > 0 ? tx.usefulCount(r.useful) : tx.useful}</button>
                {reasons.length > 0 && <button type="button" className="ach__act" data-nav onClick={() => setAsking("report")}>{tx.report}</button>}
              </>
            )}
          </div>
        )}
        <p className={msg ? `achs__note ${msg.error ? "achs__note--warn" : ""}` : "sr-only"} role="status">{msg?.text}</p>
      </div>
    </li>
  );
}

interface ListProps {
  title: string;
  empty: string;
  reviews: readonly PlayerReview[] | null;
  games: readonly Game[];
  canAct: boolean;
  onChange: (next: PlayerReview | null, id: string) => void;
  onGame: (game: Game) => void;
  note?: string | null;
  withAuthor?: boolean;
}

function ReviewList({ title, empty, reviews, games, canAct, onChange, onGame, note, withAuthor }: ListProps) {
  const [all, setAll] = useState(false);
  const [guard, setGuard] = useGuard();
  const tx = t.review.players;
  const rows = reviews && (all ? reviews : reviews.slice(0, FIRST_IN_HUB));
  const gameOf = (r: PlayerReview) => games.find((g) => g.id === r.gameId || g.versions?.some((v) => v.id === r.gameId));
  return (
    <section className="hub__tiles" aria-label={title}>
      <div className="previews__head">
        <h3>{title}</h3>
        {reviews?.some((r) => !r.mine && (r.body || r.spoiler)) && <GuardButton guard={guard} onGuard={setGuard} />}
      </div>
      {note && <p className="friends__note">{note}</p>}
      {reviews?.length === 0 && <p className="friends__note">{empty}</p>}
      {rows && rows.length > 0 && (
        <ul className="previews__list">
          {rows.map((r) => {
            const game = gameOf(r);
            return <ReviewCard key={r.id} review={r} guard={guard} finished={isFinished(game)} canAct={canAct} onChange={onChange} onGame={game && (() => onGame(game))} withGame withAuthor={withAuthor} />;
          })}
        </ul>
      )}
      {reviews && rows && reviews.length > rows.length && <button type="button" className="ach__act previews__more" data-nav onClick={() => setAll(true)}>{tx.all(reviews.length)}</button>}
    </section>
  );
}

const changed = (reviews: readonly PlayerReview[] | null, next: PlayerReview | null, id: string) => (reviews ? (next ? putReview(reviews, next) : reviews.filter((r) => r.id !== id)) : null);

interface HubListProps {
  games: readonly Game[];
  canAct: boolean;
  onGame: (game: Game) => void;
}

export function FriendReviews(props: HubListProps) {
  const [reviews, setReviews] = useState<PlayerReview[] | null>(null);
  const load = useCallback(() => void hubFriendReviews().then(setReviews).catch(() => {}), []);
  useEffect(load, [load]);
  useChanged(load);
  if (!reviews) return null;
  return <ReviewList {...props} title={t.review.players.feed} empty={t.review.players.feedNone} reviews={reviews} onChange={(next, id) => setReviews((all) => changed(all, next, id))} />;
}

export function MemberReviewList({ member, ...props }: HubListProps & { member: string | null }) {
  const [found, setFound] = useState<MemberReviews | null>(null);
  const tx = t.review.players;
  const load = useCallback(() => void hubMemberReviews(member).then(setFound).catch(() => {}), [member]);
  useEffect(load, [load]);
  useChanged(load);
  if (!found || (member && found.reviews.length === 0)) return null;
  const note = found.agreement === null ? null : tx.agreement(formatNumber(found.agreement / 100, { style: "percent" }), found.common);
  return (
    <ReviewList
      {...props}
      title={member ? tx.theirs : tx.mine}
      empty={tx.mineNone}
      note={note}
      withAuthor={false}
      reviews={found.reviews}
      onChange={(next, id) => setFound((f) => f && { ...f, reviews: changed(f.reviews, next, id) ?? [] })}
    />
  );
}
