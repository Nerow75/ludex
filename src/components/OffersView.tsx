import { useState } from "react";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";
import { FreeGamesPanel } from "./FreeGamesPanel";
import { GiveawaysPanel } from "./GiveawaysPanel";
import { EmptyState } from "./States";

export function OffersView(ctx: SectionContext) {
  const [epic, setEpic] = useState<boolean | null>(null);
  const [others, setOthers] = useState<boolean | null>(null);
  const o = t.library.offers;
  return (
    <section className="wishes" aria-label={t.common.sections.offers}>
      <FreeGamesPanel ctx={ctx} onShown={setEpic} />
      <GiveawaysPanel ctx={ctx} onShown={setOthers} />
      {epic === false && others === false && (
        <EmptyState title={o.emptyTitle} action={<button type="button" className="btn-ghost" data-nav onClick={ctx.openSettings}>{t.library.wishlist.settings}</button>}>
          {o.emptyBody}
        </EmptyState>
      )}
    </section>
  );
}
