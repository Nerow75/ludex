import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { hubMyReview, hubPublishReview, hubWithdrawReview, loadHub, openInstagram, saveReviewImage, settings, type Criterion, type Game, type PlayerReview, type Review } from "../lib/api";
import type { CardFinish } from "../lib/editions";
import { t } from "../lib/i18n";
import { AUDIENCES, type Audience } from "../lib/playerReviews";
import {
  averageScore,
  CRITERIA,
  CRITERION_LABEL,
  draftOf,
  FIRST_SCORE,
  formatScore,
  MAX_REVIEW_TEXT,
  MAX_SCORE,
  MAX_SPOILER_TEXT,
  overallScore,
  reviewOf,
  sameReview,
  SCORE_STEP,
  verdictOf,
  withScore,
} from "../lib/review";
import { remember, remembered } from "../lib/library";
import { canvasPng } from "./canvas";
import { useDialog } from "./focus";
import { CloseIcon } from "./Icons";
import { forgetReviews } from "./PlayerReviews";
import { CARD_FINISHES, CARD_FORMATS, CARD_SIZE, CARD_STYLES, drawReviewCard, loadCardArt, type CardArt, type CardFormat, type CardStyle } from "./reviewImage";

interface Props {
  game: Game;
  onSave: (game: Game, review: Review | null) => Promise<void>;
  onClose: () => void;
}

interface SliderProps {
  label: string;
  help: string;
  score: number | null;
  onScore: (score: number) => void;
  onClear?: () => void;
  clearLabel?: string;
  strong?: boolean;
}

function ScoreSlider({ label, help, score, onScore, onClear, clearLabel, strong }: SliderProps) {
  const value = Math.round((score ?? FIRST_SCORE) / SCORE_STEP) * SCORE_STEP;
  return (
    <div className={`rate ${strong ? "is-strong" : ""} ${score === null ? "is-empty" : ""}`}>
      <span className="rate__label" title={help}>{label}</span>
      <input
        type="range"
        className="slider"
        min={0}
        max={MAX_SCORE}
        step={SCORE_STEP}
        value={value}
        aria-label={label}
        aria-description={help}
        aria-valuetext={score === null ? t.review.dialog.notRated : t.review.spoken(formatScore(score))}
        style={{ ["--slider-fill" as string]: `${score === null ? 0 : value}%` }}
        onChange={(e) => onScore(Number(e.target.value))}
        onClick={(e) => score === null && onScore(Number(e.currentTarget.value))}
      />
      <span className="rate__value" aria-hidden="true">{score === null ? "·" : formatScore(score)}</span>
      <button type="button" className="btn-icon btn-icon--small rate__clear" disabled={!onClear} aria-label={clearLabel} title={clearLabel} onClick={onClear}>
        <CloseIcon />
      </button>
    </div>
  );
}

export function ReviewDialog({ game, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(() => draftOf(game.review));
  const [format, setFormat] = useState(() => remembered<CardFormat>("cardFormat", CARD_FORMATS, "story"));
  const [style, setStyle] = useState(() => remembered<CardStyle>("cardStyle", CARD_STYLES, "cover"));
  const [picked, setPicked] = useState(() => remembered<CardFinish | "none">("cardFinish", CARD_FINISHES, "none"));
  const [finishes, setFinishes] = useState<CardFinish[]>([]);
  const [art, setArt] = useState<CardArt | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [access, setAccess] = useState<"none" | "signedOut" | "ready">("none");
  const [online, setOnline] = useState<PlayerReview | null>(null);
  const [picking, setPicking] = useState<Audience | null>(null);
  const warned = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tx = t.review.dialog;
  const share = t.review.share;
  const pub = t.review.players.publish;

  const finish = picked !== "none" && finishes.includes(picked) ? picked : null;
  const review = reviewOf(draft);
  const score = overallScore(draft);
  const published: Audience = online?.audience ?? "me";
  const audience = picking ?? published;
  const changed = !sameReview(review, game.review);
  const dirty = changed || audience !== published;
  const chosen = draft.overall !== null;
  const average = averageScore(draft.scores);

  const change = (next: typeof draft) => {
    warned.current = false;
    setMsg(null);
    setDraft(next);
  };
  const rate = (criterion: Criterion, value: number | null) => change(withScore(draft, criterion, value));

  const leave = () => {
    if (!dirty || warned.current || (!review && !game.review)) return onClose();
    warned.current = true;
    setMsg({ text: tx.unsaved, error: false });
  };
  useDialog(rootRef, leave);

  useEffect(() => {
    let alive = true;
    settings()
      .then((s) => alive && setFinishes(s.editions?.cardFinishes ?? []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    loadHub()
      .then(async (hub) => {
        if (!alive || !hub.available) return;
        if (!hub.signedIn) return setAccess("signedOut");
        if (hub.offline || hub.snapshot?.me.suspension) return;
        const mine = await hubMyReview(game.id);
        if (!alive) return;
        setOnline(mine);
        setAccess("ready");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [game.id]);

  useEffect(() => {
    let alive = true;
    loadCardArt(game).then((loaded) => alive && setArt(loaded));
    return () => {
      alive = false;
    };
  }, [game.coverUrl, game.heroUrl, game.title]);

  useEffect(() => {
    if (!art || score === null || !canvasRef.current) return;
    try {
      drawReviewCard(canvasRef.current, game, draft, art, format, style, finish);
    } catch (e) {
      setMsg({ text: String(e), error: true });
    }
  }, [art, draft, finish, format, style, game.title, score]);

  const run = async (action: () => Promise<string | null>, failed?: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const text = await action();
      if (changed && review) await onSave(game, review);
      setMsg(text ? { text, error: false } : null);
    } catch (e) {
      setMsg({ text: failed ?? String(e), error: true });
    } finally {
      setBusy(false);
    }
  };
  const copy = () =>
    run(async () => {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": canvasPng(canvasRef.current!) })]);
      return share.copied;
    }, share.copyFailed);
  const saveImage = () =>
    run(async () => {
      const png = await canvasPng(canvasRef.current!);
      const file = await saveReviewImage(new Uint8Array(await png.arrayBuffer()));
      return file && share.saved(file);
    });
  const instagram = () => run(() => openInstagram().then(() => null));
  const store = async (next: Review | null) => {
    if (busy) return;
    setBusy(true);
    const keep = next !== null && audience !== "me";
    let stage: "local" | "online" = "local";
    try {
      if (!sameReview(next, game.review)) await onSave(game, next);
      stage = "online";
      if (keep) setOnline(await hubPublishReview(game.id, audience));
      else if (online) {
        await hubWithdrawReview(online.id);
        setOnline(null);
      }
      if (keep || online) forgetReviews();
      onClose();
    } catch (e) {
      const failed = keep ? pub.failed : pub.withdrawFailed;
      setMsg({ text: stage === "local" ? String(e) : failed(String(e)), error: true });
      setBusy(false);
    }
  };

  const ready = score !== null && art !== null && !busy;
  const { width, height } = CARD_SIZE[format];
  const choice = <T extends string>(label: string, values: readonly T[], names: Record<T, string>, value: T, onChoose: (value: T) => void) => (
    <div className="seg" role="group" aria-label={label}>
      {values.map((v) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChoose(v)}>{names[v]}</button>
      ))}
    </div>
  );

  return createPortal(
    <div
      className="report"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) leave();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="report__box review" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="review-title">
        <header className="report__head">
          <h2 id="review-title">{tx.title(game.title)}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.closeTitle} onClick={leave}>
            <CloseIcon />
          </button>
        </header>
        <div className="review__cols">
          <section className="review__form" aria-label={tx.criteria}>
            <p className="review__help">{tx.help}</p>
            {CRITERIA.map((c) => (
              <ScoreSlider
                key={c}
                label={CRITERION_LABEL[c]}
                help={t.review.criteriaHelp[c]}
                score={draft.scores[c] ?? null}
                onScore={(value) => rate(c, value)}
                onClear={draft.scores[c] === undefined ? undefined : () => rate(c, null)}
                clearLabel={tx.clearScore(CRITERION_LABEL[c])}
              />
            ))}
            <div className="review__overall">
              <ScoreSlider
                strong
                label={tx.overall}
                help={chosen ? tx.chosen : tx.automatic}
                score={score}
                onScore={(value) => change({ ...draft, overall: value })}
                onClear={chosen ? () => change({ ...draft, overall: null }) : undefined}
                clearLabel={average === null ? tx.clearScore(tx.overall) : tx.backToAverage}
              />
              <p className="review__help">{score === null ? tx.notRated : `${verdictOf(score)} · ${chosen ? tx.chosen : tx.automatic}`}</p>
            </div>
            <label className="review__field">
              <span className="review__caption">
                {tx.text}
                <small id="review-left">{tx.left(Math.max(0, MAX_REVIEW_TEXT - [...draft.text].length))}</small>
              </span>
              <textarea
                className="inline-input review__input"
                rows={4}
                value={draft.text}
                maxLength={MAX_REVIEW_TEXT}
                aria-label={tx.text}
                aria-describedby="review-left"
                placeholder={tx.textPlaceholder}
                onChange={(e) => change({ ...draft, text: e.target.value })}
              />
            </label>
            {(access !== "none" || draft.spoiler) && (
              <label className="review__field">
                <span className="review__caption">
                  {pub.spoiler}
                  <small id="review-spoiler-left">{tx.left(Math.max(0, MAX_SPOILER_TEXT - [...draft.spoiler].length))}</small>
                </span>
                <textarea
                  className="inline-input review__input"
                  rows={3}
                  value={draft.spoiler}
                  maxLength={MAX_SPOILER_TEXT}
                  aria-label={pub.spoiler}
                  aria-describedby="review-spoiler-left"
                  placeholder={pub.spoilerPlaceholder}
                  onChange={(e) => change({ ...draft, spoiler: e.target.value })}
                />
              </label>
            )}
          </section>
          <section className="review__side" aria-label={share.title}>
            <div className="review__picks">
              {choice(share.format, CARD_FORMATS, share.formats, format, (f) => {
                setFormat(f);
                remember("cardFormat", f);
              })}
              {choice(share.style, CARD_STYLES, share.styles, style, (s) => {
                setStyle(s);
                remember("cardStyle", s);
              })}
              {finishes.length > 0 &&
                choice(share.finish, ["none", ...finishes], share.finishes, finish ?? "none", (f) => {
                  setPicked(f);
                  remember("cardFinish", f);
                })}
            </div>
            <div className="review__stage">
              {score === null ? (
                <p className="review__help">{share.empty}</p>
              ) : (
                <canvas ref={canvasRef} className="review__card" width={width} height={height} role="img" aria-label={share.preview(game.title, formatScore(score))} />
              )}
            </div>
            <div className="review__acts">
              <button type="button" className="btn-ghost set__small" disabled={!ready} onClick={copy}>{share.copy}</button>
              <button type="button" className="btn-ghost set__small" disabled={!ready} onClick={saveImage}>{share.save}</button>
              {format === "post" && <button type="button" className="btn-ghost set__small" disabled={!ready} onClick={instagram}>{share.openInstagram}</button>}
            </div>
            <p className="review__help">{format === "story" ? share.storyHint : share.postHint}</p>
          </section>
        </div>
        <footer className="review__foot">
          {access === "signedOut" && <p className="review__help review__who">{pub.signUp}</p>}
          {access === "ready" && (
            <div className="review__who">
              <span>{pub.label}</span>
              {choice(pub.label, AUDIENCES, pub.audiences, audience, (a) => {
                warned.current = false;
                setMsg(null);
                setPicking(a);
              })}
            </div>
          )}
          <p className={`set__msg ${msg?.error ? "is-error" : ""}`} role="status">{msg?.text ?? (audience === "me" ? tx.local : pub.sent(game.title, audience === "friends"))}</p>
          {game.review && <button type="button" className="btn-ghost set__small" disabled={busy} onClick={() => store(null)}>{tx.remove}</button>}
          <button type="button" className="btn-ghost set__small is-primary" disabled={!review || !dirty || busy} onClick={() => store(review)}>{audience === "me" ? tx.save : pub.save}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
