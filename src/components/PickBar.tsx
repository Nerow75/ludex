import { useEffect, useState } from "react";
import { MAX_COLLECTION_NAME, type Collection, type Game } from "../lib/api";
import type { MenuEntry, Point } from "../lib/contextMenu";
import { t } from "../lib/i18n";
import { picksCollections, picksStatuses, picksToFavorite, picksToHide, type PicksAction } from "../lib/picks";
import { ContextMenu } from "./ContextMenu";
import { BoardIcon, CloseIcon, EyeOffIcon, StarIcon, TagIcon } from "./Icons";
import { InlineInput } from "./InlineInput";

interface Props {
  games: readonly Game[];
  total: number;
  collections: readonly Collection[];
  naming: boolean;
  onAction: (action: PicksAction) => void;
  onAll: () => void;
  onName: (name: string) => void;
  onNamed: () => void;
}

interface Open {
  kind: "status" | "collections";
  at: Point;
  keyboard: boolean;
  from: HTMLElement;
}

export function PickBar({ games, total, collections, naming, onAction, onAll, onName, onNamed }: Props) {
  const [open, setOpen] = useState<Open | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const text = t.app.picks;
  const menu = t.extras.menu;
  const favorite = picksToFavorite(games);
  const hide = picksToHide(games);
  const entries: MenuEntry<PicksAction>[] = open ? (open.kind === "status" ? picksStatuses(games) : picksCollections(games, collections)) : [];

  const show = (kind: Open["kind"]) => (e: React.MouseEvent<HTMLElement>) => {
    const from = e.currentTarget;
    const box = from.getBoundingClientRect();
    setOpen({ kind, at: { x: box.left, y: box.top }, keyboard: e.detail === 0, from });
  };

  return (
    <div className={`picks${shown ? " is-on" : ""}`} role="toolbar" aria-label={text.label}>
      <span className="picks__count" role="status">{text.count(games.length)}</span>
      {naming ? (
        <InlineInput className="picks__name" maxLength={MAX_COLLECTION_NAME} label={text.collectionName} placeholder={text.collectionName} onSubmit={onName} onDone={onNamed} />
      ) : (
        <>
          {games.length < total && <button type="button" className="picks__act picks__all" onClick={onAll}>{text.all}</button>}
          <span className="picks__sep" aria-hidden="true" />
          <button type="button" className="picks__act" title={favorite ? menu.addFavorite : menu.removeFavorite} aria-label={favorite ? menu.addFavorite : menu.removeFavorite} onClick={() => onAction({ kind: "favorite", value: favorite })}>
            <StarIcon filled={!favorite} /><span>{text.favorite}</span>
          </button>
          <button type="button" className="picks__act" title={menu.status} aria-label={menu.status} aria-haspopup="menu" aria-expanded={open?.kind === "status"} onClick={show("status")}>
            <BoardIcon /><span>{menu.status}</span>
          </button>
          <button type="button" className="picks__act" title={menu.addToCollection} aria-label={menu.addToCollection} aria-haspopup="menu" aria-expanded={open?.kind === "collections"} onClick={show("collections")}>
            <TagIcon /><span>{text.collection}</span>
          </button>
          <button type="button" className="picks__act" title={hide ? menu.hide : menu.unhide} aria-label={hide ? menu.hide : menu.unhide} onClick={() => onAction({ kind: "hide", value: hide })}>
            <EyeOffIcon /><span>{hide ? menu.hide : menu.unhide}</span>
          </button>
        </>
      )}
      <button type="button" className="picks__act picks__close" aria-label={text.clear} title={text.clearHint} onClick={() => onAction({ kind: "clear" })}><CloseIcon /></button>
      {open && (
        <ContextMenu
          key={open.kind}
          entries={entries}
          at={open.at}
          label={open.kind === "status" ? menu.status : menu.addToCollection}
          keyboard={open.keyboard}
          onAction={onAction}
          onClose={(restore) => {
            if (restore) open.from.focus({ preventScroll: true });
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
