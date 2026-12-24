import { useEffect, useState } from "react";
import { epicFreeGames, onEpicFreeChanged, openEpicFree, type FreeGames, type FreeOffer } from "../lib/api";
import { freeChecked, offerLabel, offerMeta } from "../lib/freeGames";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";

/** Vignette d'Epic ; cadre vide si elle ne se charge pas. */
export function OfferImage({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <span className="freebie__img" aria-hidden="true" />;
  return <img className="freebie__img" src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export function OfferOwned({ id, ctx }: { id: string | null; ctx: SectionContext }) {
  if (!id) return null;
  const game = ctx.games.find((g) => g.id === id);
  const w = t.library.wishlist;
  if (!game) return <span className="wish__owned">{w.owned}</span>;
  return (
    <button type="button" className="wish__owned is-link" data-nav onClick={() => ctx.openGame(game)} aria-label={w.ownedOpen(game.title)}>
      {w.owned}
    </button>
  );
}

/**
 * Jeux gratuits de la semaine sur l'Epic Games Store, écran « Jeux offerts » : liste lue
 * par Rust (aucun compte), page ouverte dans le launcher Epic. Caché s'il n'y a rien à montrer.
 */
export function FreeGamesPanel({ ctx, onShown }: { ctx: SectionContext; onShown: (shown: boolean) => void }) {
  const [free, setFree] = useState<FreeGames | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Les jeux de la bibliothèque changent : « Déjà à toi » relu.
  const ids = ctx.games.length;

  useEffect(() => {
    let alive = true;
    epicFreeGames()
      .then((f) => alive && setFree(f))
      .catch((e) => alive && setError(String(e)));
    const off = onEpicFreeChanged((f) => setFree(f));
    return () => {
      alive = false;
      off.then((stop) => stop()).catch(() => {});
    };
  }, [ids]);

  const f = t.library.freeGames;
  const items = free?.items ?? [];
  const open = (offer: FreeOffer) => {
    openEpicFree(offer.id).catch((err) => setError(String(err)));
  };
  const hidden = !free || free.off || (items.length === 0 && !free.loading && !error && !!free.checked);
  const known = !!free || !!error;
  useEffect(() => {
    if (known) onShown(!hidden);
  }, [known, hidden]);
  if (hidden) return null;

  return (
    <section className="freebies" aria-labelledby="freebies-title">
      <div className="freebies__head">
        <h3 id="freebies-title">{f.title}</h3>
        <p className="wishes__note">
          {f.help} {freeChecked(free.checked)}
        </p>
      </div>
      {error && <p className="wishes__msg" role="alert">{error}</p>}
      {items.length === 0 && (
        <p className="wishes__note" role="status">
          {free.loading ? f.loading : free.checked ? "" : f.unreachable}
        </p>
      )}
      {items.length > 0 && (
        <ul className="freebies__list">
          {items.map((o) => (
            <li key={`${o.id}-${o.start}`} className={o.current ? "freebie is-now" : "freebie"}>
              <span className="sr-only">{offerLabel(o)}</span>
              <OfferImage url={o.imageUrl} />
              <span className="freebie__badge" aria-hidden="true">{o.current ? f.now : f.soon}</span>
              <div className="freebie__text" aria-hidden="true">
                <span className="wish__title">{o.title}</span>
                <span className="wish__meta">{offerMeta(o)}</span>
              </div>
              <div className="freebie__actions">
                <OfferOwned id={o.owned} ctx={ctx} />
                <button type="button" className="btn-ghost" data-nav onClick={() => open(o)} aria-label={f.openLabel(o.title)}>
                  {f.open}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
