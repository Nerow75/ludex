import { useEffect, useState } from "react";
import { giveaways, onGiveawaysChanged, openGiveaway, type Giveaways } from "../lib/api";
import { freeChecked } from "../lib/freeGames";
import { fromElsewhere, giftLabel, giftMeta, GIFTS_SHOWN, shopLabel } from "../lib/giveaways";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";
import { OfferImage, OfferOwned } from "./FreeGamesPanel";

export function GiveawaysPanel({ ctx, onShown }: { ctx: SectionContext; onShown: (shown: boolean) => void }) {
  const [list, setList] = useState<Giveaways | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const count = ctx.games.length;

  useEffect(() => {
    let alive = true;
    giveaways()
      .then((g) => alive && setList(g))
      .catch((e) => alive && setError(String(e)));
    const off = onGiveawaysChanged((g) => setList(g));
    return () => {
      alive = false;
      off.then((stop) => stop()).catch(() => {});
    };
  }, [count]);

  const hidden = !list || list.off || (list.items.length === 0 && !list.loading && !error && !!list.checked);
  const known = !!list || !!error;
  useEffect(() => {
    if (known) onShown(!hidden);
  }, [known, hidden]);
  if (hidden) return null;
  const g = t.library.giveaways;
  const shown = open ? list.items : list.items.slice(0, GIFTS_SHOWN);
  const rest = list.items.length - GIFTS_SHOWN;
  const show = (id: string | null) => {
    openGiveaway(id).catch((e) => setError(String(e)));
  };

  return (
    <section className="freebies" aria-labelledby="giveaways-title">
      <div className="freebies__head">
        <h3 id="giveaways-title">{g.title}</h3>
        <p className="wishes__note">
          {g.help} {freeChecked(list.checked)}
        </p>
      </div>
      {error && <p className="wishes__msg" role="alert">{error}</p>}
      {list.items.length === 0 && (
        <p className="wishes__note" role="status">
          {list.loading ? g.loading : list.checked ? "" : g.unreachable}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="freebies__list">
          {shown.map((gift) => (
            <li key={gift.id} className="freebie">
              <span className="sr-only">{giftLabel(gift)}</span>
              <OfferImage url={gift.imageUrl} />
              <span className="freebie__badge" aria-hidden="true">{shopLabel(gift.shop)}</span>
              <div className="freebie__text" aria-hidden="true">
                <span className="wish__title">{gift.title}</span>
                <span className="wish__meta">{giftMeta(gift)}</span>
              </div>
              <div className="freebie__actions">
                <OfferOwned id={gift.owned} ctx={ctx} />
                <button type="button" className="btn-ghost" data-nav onClick={() => show(gift.id)} aria-label={g.openLabel(gift.title, shopLabel(gift.shop))}>
                  {gift.shop === "steam" ? t.library.wishlist.viewInSteam : g.open}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(rest > 0 || fromElsewhere(list.items)) && (
        <div className="freebies__foot">
          {rest > 0 && (
            <button type="button" className="btn-ghost" data-nav aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? g.less : g.more(rest)}
            </button>
          )}
          {fromElsewhere(list.items) && (
            <button type="button" className="wish__source" data-nav onClick={() => show(null)}>{g.source}</button>
          )}
        </div>
      )}
    </section>
  );
}
