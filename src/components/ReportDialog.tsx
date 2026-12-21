// « Signaler un problème » (bas de la barre latérale, haut des Paramètres) : ouvre une issue GitHub
// déjà remplie, ou copie un message pour qui n'a pas de compte. Les deux textes viennent de Rust
// (`problem_report.rs`) : celui de l'issue, publique, est montré en entier avant l'ouverture.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openProblemReport, problemReport, type ProblemReport } from "../lib/api";
import { t } from "../lib/i18n";
import { trapTab } from "./focus";
import { CloseIcon } from "./Icons";

export function ReportDialog({ onClose }: { onClose: () => void }) {
  const [report, setReport] = useState<ProblemReport | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [showText, setShowText] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const tx = t.settings.report;

  useEffect(() => {
    problemReport()
      .then(setReport)
      .catch((e) => setMsg({ text: String(e), error: true }));
  }, []);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const buttons = () => [...(rootRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    buttons()[0]?.focus();
    // La manette passe par ces mêmes touches (`has-dialog`, voir `useGamepad` dans App).
    document.documentElement.classList.add("has-dialog");
    const onKey = (e: KeyboardEvent) => {
      // Phase de capture sur window : rien ne passe aux raccourcis de l'écran principal.
      e.stopPropagation();
      if (trapTab(e, rootRef.current)) return;
      const active = document.activeElement;
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      } else if (e.key === "F5") {
        e.preventDefault(); // pas de rechargement de la WebView
      } else if (e.key === "Enter" && active instanceof HTMLButtonElement) {
        e.preventDefault();
        if (!e.repeat) active.click();
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (active instanceof HTMLButtonElement || !e.isTrusted)) {
        e.preventDefault();
        const list = buttons();
        const at = list.indexOf(active as HTMLButtonElement) + (e.key === "ArrowDown" ? 1 : -1);
        list[Math.min(Math.max(at, 0), list.length - 1)]?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.documentElement.classList.remove("has-dialog");
      before?.focus?.();
    };
  }, []);

  const openIssue = () =>
    openProblemReport()
      .then(() => setMsg({ text: tx.opened, error: false }))
      .catch((e) => setMsg({ text: String(e), error: true }));

  const copy = () => {
    if (!report) return;
    navigator.clipboard
      .writeText(report.message)
      .then(() => setMsg({ text: tx.copied, error: false }))
      .catch(() => {
        // Presse-papiers refusé : le texte reste sélectionnable à la main.
        setShowText(true);
        setMsg({ text: tx.copyFailed, error: true });
      });
  };

  return createPortal(
    <div
      className="report"
      // Un portail remonte les événements React à ses parents : ils s'arrêtent ici.
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="report__box" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="report-title">
        <header className="report__head">
          <h2 id="report-title">{tx.title}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.closeTitle} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <section className="report__way" aria-labelledby="report-github">
          <h3 id="report-github">{tx.github}</h3>
          <p>{tx.githubHelp}</p>
          <pre className="diag__text report__text" tabIndex={0} aria-label={tx.publicText} aria-busy={!report}>{report?.public ?? tx.loading}</pre>
          <button type="button" className="btn-ghost set__small is-primary" disabled={!report} onClick={openIssue}>{tx.openGithub}</button>
        </section>
        <section className="report__way" aria-labelledby="report-private">
          <h3 id="report-private">{tx.noAccount}</h3>
          <p>{tx.noAccountHelp}</p>
          {showText && report && <textarea className="diag__text" readOnly value={report.message} aria-label={tx.privateText} onFocus={(e) => e.currentTarget.select()} />}
          <button type="button" className="btn-ghost set__small" disabled={!report} onClick={copy}>{tx.copy}</button>
        </section>
        <p className={`set__msg ${msg?.error ? "is-error" : ""}`} role="status">{msg?.text}</p>
      </div>
    </div>,
    document.body,
  );
}
