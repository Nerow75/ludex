// « Quoi de neuf » : notes de la version installée, montrées une fois après une mise à jour et
// rouvertes depuis Paramètres > À propos. Même mise en page que l'écran de premier lancement.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openReleasePage, type WhatsNewInfo } from "../lib/api";
import { t, useLang } from "../lib/i18n";
import { ludexVersion } from "../lib/format";
import { releaseNotes, type NoteSpan } from "../lib/releaseNotes";
import { currentFocus, trapTab } from "./focus";
import { LudexMark } from "./Icons";

interface Props {
  info: WhatsNewInfo;
  /** Une manette est branchée : ses boutons accompagnent les touches. */
  pad: boolean;
  onClose: () => void;
}

/** Durée du fondu de sortie (celle de `.welcome`). */
const LEAVE_MS = 160;
/** Défilement par flèche, en pixels. */
const SCROLL_STEP = 80;

const spans = (list: NoteSpan[]) =>
  list.map((s, i) => (s.style === "strong" ? <b key={i}>{s.text}</b> : s.style === "code" ? <code key={i}>{s.text}</code> : s.text));

export default function WhatsNew({ info, pad, onClose }: Props) {
  const language = useLang();
  const blocks = useMemo(() => releaseNotes(info.notes, language), [info.notes, language]);
  const w = t.settings.whatsNew;
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(onClose);
  live.current = onClose;

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => live.current(), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  // Toutes les touches s'arrêtent ici (phase de capture) : aucun raccourci de la bibliothèque
  // derrière. La manette arrive par des `keydown` relayés. Focus rendu à la fermeture.
  useEffect(() => {
    const before = currentFocus();
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "F4") return; // Alt+F4 garde son effet (fermer la fenêtre)
      e.stopPropagation();
      if (trapTab(e, root.current)) return;
      const page = (body.current?.clientHeight ?? 0) * 0.9;
      const scroll: Record<string, number> = { ArrowUp: -SCROLL_STEP, ArrowDown: SCROLL_STEP, PageUp: -page, PageDown: page };
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        // Touche maintenue avant l'ouverture : le panneau reste.
        if (e.repeat) return;
        const button = document.activeElement?.closest<HTMLElement>("button");
        (button && root.current?.contains(button) ? button : closeBtn.current)?.click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setLeaving(true);
      } else if (e.key in scroll) {
        e.preventDefault();
        body.current?.scrollBy({ top: scroll[e.key] });
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const buttons = [...(root.current?.querySelectorAll<HTMLElement>(".whatsnew__go button") ?? [])];
        buttons[e.key === "ArrowLeft" ? 0 : buttons.length - 1]?.focus();
      } else if (e.key === "F5" || e.ctrlKey || e.metaKey) {
        e.preventDefault(); // ni rechargement de la WebView, ni raccourci du navigateur
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      ref={root}
      className={`welcome whatsnew ${leaving ? "is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="whatsnew-title"
      // Un portail remonte les événements React à ses parents : ils s'arrêtent ici.
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="welcome__panel whatsnew__panel">
        <span className="welcome__brand"><LudexMark size={28} />Ludex</span>
        <header className="welcome__head">
          <h1 id="whatsnew-title">{w.title} <b>{ludexVersion(info.version)}</b></h1>
        </header>
        <div ref={body} className="whatsnew__body" tabIndex={0} role="region" aria-labelledby="whatsnew-title">
          {blocks.map((b, i) =>
            b.kind === "title" ? (
              <h2 key={i}>{spans(b.spans)}</h2>
            ) : b.kind === "text" ? (
              <p key={i}>{spans(b.spans)}</p>
            ) : (
              <ul key={i}>{b.items.map((item, j) => <li key={j}>{spans(item)}</li>)}</ul>
            ),
          )}
        </div>
        {error && <p className="set__msg is-error" role="alert">{error}</p>}
        <div className="welcome__go whatsnew__go">
          <button ref={closeBtn} type="button" className="btn-play" onClick={() => setLeaving(true)}>{w.close}</button>
          <span className="welcome__hint"><kbd>{t.app.key.enter}</kbd>{pad && <kbd className="pad">A</kbd>}</span>
          <button type="button" className="welcome__link welcome__skip" onClick={() => openReleasePage().catch((e) => setError(String(e)))}>{w.page}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
