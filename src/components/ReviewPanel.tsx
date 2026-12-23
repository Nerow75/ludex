import type { Game } from "../lib/api";
import { t } from "../lib/i18n";
import { CRITERION_LABEL, formatScore, overallScore, ratedCriteria, verdictOf } from "../lib/review";
import { ImageIcon, SlidersIcon } from "./Icons";

export function ReviewPanel({ game, onReview }: { game: Game; onReview: (game: Game) => void }) {
  const tx = t.review;
  const score = overallScore(game.review);
  const open = () => onReview(game);
  return (
    <div className="fiche__block">
      <div className="fiche__row">
        <p className="fiche__label" role="heading" aria-level={3} id="review-block">{tx.title}</p>
        {score !== null && <button type="button" className="fiche__link" id="review-edit" aria-labelledby="review-edit review-block" data-nav onClick={open}>{tx.edit}</button>}
      </div>
      {score === null || !game.review ? (
        <button type="button" className="strip__note is-empty" data-nav onClick={open}>
          <SlidersIcon />
          <span>{tx.rate}</span>
        </button>
      ) : (
        <>
          <p className="review__score" aria-label={tx.overallOf(formatScore(score), verdictOf(score))} role="img">
            <b>{formatScore(score)}</b>
            <span>{tx.outOf}</span>
            <strong>{verdictOf(score)}</strong>
          </p>
          <div className="lifespan">
            {ratedCriteria(game.review.scores).map(({ criterion, score: value }) => (
              <div className="lifespan__row" key={criterion}>
                <span className="lifespan__label">{CRITERION_LABEL[criterion]}</span>
                <span className="lifespan__track" aria-hidden="true">
                  <span className="lifespan__fill" style={{ width: `${value}%` }} />
                </span>
                <span className="lifespan__value">{formatScore(value)}</span>
              </div>
            ))}
          </div>
          {game.review.text && <p className="review__text">{game.review.text}</p>}
          <button type="button" className="btn-ghost set__small review__share" data-nav onClick={open}>
            <ImageIcon />
            {tx.shareAction}
          </button>
        </>
      )}
    </div>
  );
}
