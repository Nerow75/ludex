import type { ArtKind } from "../lib/api";
import { t } from "../lib/i18n";

export interface DragTarget {
  gameId: string | null;
  kind: ArtKind | null;
  box: { left: number; top: number; width: number; height: number } | null;
}

export function dragTargetAt(x: number, y: number, openId: string | null): DragTarget {
  const under = document.elementFromPoint(x, y);
  const boxOf = (el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { left, top, width, height };
  };
  if (openId) {
    const slot = under?.closest<HTMLElement>("[data-art-slot]");
    const dialog = under?.closest<HTMLElement>("[data-art-dialog]");
    const kind = (slot?.dataset.artSlot ?? dialog?.dataset.artDialog) as ArtKind | undefined;
    const el = slot ?? (kind && dialog?.querySelector(`[data-art-slot="${kind}"]`));
    return kind && el ? { gameId: openId, kind, box: boxOf(el) } : { gameId: null, kind: null, box: null };
  }
  const card = under?.closest<HTMLElement>("[data-game], [data-fiche]");
  const gameId = card?.dataset.game ?? card?.dataset.fiche;
  return card && gameId ? { gameId, kind: null, box: boxOf(card) } : { gameId: null, kind: null, box: null };
}

export function DragMark({ target, title }: { target: DragTarget; title: string | null }) {
  const tx = t.fiche.images;
  return (
    <div className="dragmark" role="status">
      {target.box && <span className="dragmark__box" style={target.box} />}
      <p>{title ? tx.dropOn(title) : tx.dropFree}</p>
    </div>
  );
}
