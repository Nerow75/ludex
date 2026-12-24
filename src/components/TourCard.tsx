import { useEffect, useState } from "react";
import { scrollBehavior } from "../lib/accessibility";
import { t } from "../lib/i18n";
import { TOURS, type TourPoint } from "../lib/tour";
import { Mascot } from "./Mascot";

const SETTLE_MS = 700;
const ON_SCREEN = 0.8;

interface Props {
  id: string;
  onSeen: (id: string) => void;
  onStop: () => void;
}

const targetOf = (point: TourPoint): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(point.target)].find((el) => el.getClientRects().length > 0) ?? null;

export function TourCard({ id, onSeen, onStop }: Props) {
  const [points, setPoints] = useState<readonly TourPoint[]>([]);
  const [at, setAt] = useState(0);
  const point = points[at];

  useEffect(() => {
    let shown = false;
    const timer = window.setTimeout(() => {
      const here = TOURS[id].filter((p) => targetOf(p));
      shown = here.length > 0;
      setPoints(here);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      if (shown) onSeen(id);
    };
  }, [id]);

  useEffect(() => {
    if (!point) return;
    const target = targetOf(point);
    target?.setAttribute("data-tour", "");
    const top = target?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * ON_SCREEN) target?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
    return () => target?.removeAttribute("data-tour");
  }, [point]);

  if (!point) return null;
  const tx = t.welcome.tour;
  const text = tx.points[point.id];
  const last = at === points.length - 1;
  return (
    <aside className="tour" aria-label={tx.label}>
      <span className="tour__cat"><Mascot scene="hello" next="idle" scale={1} /></span>
      <div className="tour__text" role="status">
        <b>{text.title}</b>
        <p>{text.body}</p>
      </div>
      <div className="tour__acts">
        <button type="button" className="btn-ghost set__small is-primary" onClick={() => (last ? onSeen(id) : setAt(at + 1))}>{last ? tx.done : tx.next}</button>
        {!last && <button type="button" className="btn-ghost set__small" onClick={() => onSeen(id)}>{tx.skip}</button>}
        {points.length > 1 && <span className="tour__step">{tx.step(at + 1, points.length)}</span>}
        <button type="button" className="tour__stop" onClick={onStop}>{tx.stop}</button>
      </div>
    </aside>
  );
}
