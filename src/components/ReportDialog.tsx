// « Signaler un problème » (bas de la barre latérale, haut des Paramètres) : ouvre une issue GitHub
// déjà remplie, ou copie un message pour qui n'a pas de compte. Les deux textes viennent de Rust
// (`problem_report.rs`) : celui de l'issue, publique, est montré en entier avant l'ouverture.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openProblemReport, problemReport, type ProblemReport } from "../lib/api";
import { t } from "../lib/i18n";
import { useDialog } from "./focus";
import { CloseIcon } from "./Icons";

export function ReportDialog({ onClose }: { onClose: () => void }) {
  const [report, setReport] = useState<ProblemReport | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [showText, setShowText] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tx = t.settings.report;

  useEffect(() => {
    problemReport()
      .then(setReport)
      .catch((e) => setMsg({ text: String(e), error: true }));
  }, []);

  useDialog(rootRef, onClose);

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
