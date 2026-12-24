import type { ReactNode } from "react";
import { t } from "../lib/i18n";
import { Mascot } from "./Mascot";

/** Squelette du premier scan : même géométrie que l'écran chargé, pour éviter les sauts. */
export function LibrarySkeleton() {
  return (
    <div className="skeleton" role="status" aria-busy="true" aria-label={t.common.skeleton}>
      <div className="sk sk--line" style={{ width: 120 }} />
      <div className="resume__grid">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="sk sk--tile">{i === 0 && <Mascot scene="search" loops={24} />}</div>)}
      </div>
      <div className="sk sk--line" style={{ width: 160, margin: "24px 0 16px" }} />
      <div className="grid">
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className="card">
            <div className="sk sk--cover" />
            <div className="sk sk--line" style={{ width: "80%" }} />
            <div className="sk sk--line" style={{ width: "45%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

interface EmptyProps {
  awake?: boolean;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ awake = false, title, children, action }: EmptyProps) {
  return (
    <div className="empty" role="status">
      <span className="empty__cat"><Mascot scene={awake ? "lost" : "sleep"} loops={awake ? 2 : 3} hover="hello" /></span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
