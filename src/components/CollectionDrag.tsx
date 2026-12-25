import { useEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Game } from "../lib/api";
import { t } from "../lib/i18n";
import { Cover } from "./Cover";
import { useCardDrag } from "./useCardDrag";

const ZONE = "data-drop";

interface Props {
  scroll: RefObject<HTMLElement | null>;
  groupOf: (id: string) => readonly Game[];
  onDrop: (id: string, collection: string) => void;
}

export function CollectionDrag({ scroll, groupOf, onDrop }: Props) {
  const { drag, grab } = useCardDrag(ZONE, onDrop);
  const start = useRef(grab);
  start.current = grab;

  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      const id = (e.target as Element).closest(".card__hit, .lrow__hit")?.closest<HTMLElement>("[data-game]")?.dataset.game;
      if (id && document.querySelector(`[${ZONE}]`)) start.current(id)(e);
    };
    el.addEventListener("pointerdown", down);
    return () => el.removeEventListener("pointerdown", down);
  }, [scroll]);

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    document.documentElement.dataset.dragging = "";
    return () => {
      delete document.documentElement.dataset.dragging;
    };
  }, [dragging]);

  const over = drag?.over ?? null;
  useEffect(() => {
    const zone = over && document.querySelector<HTMLElement>(`[${ZONE}="${CSS.escape(over)}"]`);
    if (!zone) return;
    zone.classList.add("is-over");
    return () => zone.classList.remove("is-over");
  }, [over]);

  const group = drag ? groupOf(drag.id) : [];
  if (!drag || !group.length) return null;
  return createPortal(
    <div className="board__ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
      <Cover game={group[0]} className="board__cover" />
      <b>{group.length > 1 ? t.library.gameCount(group.length) : group[0].title}</b>
    </div>,
    document.body,
  );
}
