// Diagnostic des launchers (bas des Paramètres) : état de chaque source au dernier scan, chemins et
// clés lus, jeux écartés, services en ligne, versions. « Copier le rapport » met dans le presse-papiers
// le texte anonymisé préparé par Rust (`diagnostic.rs`), pour déboguer un PC qui n'est pas le sien,
// avec la fin du journal d'erreurs ; « Ouvrir le journal » montre `ludex.log` dans l'Explorateur.
import { useCallback, useEffect, useState } from "react";
import { diagnostic as getDiagnostic, openLog, scanLibrary, type DiagSource, type Diagnostic, type ScanResult } from "../lib/api";
import { problems, serviceState, sourceDetail, sourceState, sourceTone } from "../lib/diagnostic";
import { discordState } from "../lib/discord";
import { gogDiagState } from "../lib/gog";
import { epicDiagState, steamKeyDiagState } from "../lib/notInstalled";
import { ludexVersion, relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { ChevronRightIcon } from "./Icons";

interface Props {
  /** Dernier scan connu du front : le diagnostic est relu quand il change (premier scan fini, rescan). */
  scan: ScanResult | null;
  /** Bibliothèque relue par « Relire ». */
  onScan: (scan: ScanResult) => void;
}

function SourceRow({ source, open, onToggle }: { source: DiagSource; open: boolean; onToggle: () => void }) {
  const tone = sourceTone(source);
  const detail = sourceDetail(source);
  const body = `diag-${source.id}`;
  const d = t.settings.diagnostic;
  return (
    <li className={`diag__src is-${tone}`}>
      <button type="button" className="diag__head" data-nav aria-expanded={open} aria-controls={body} onClick={onToggle}>
        <span className="diag__dot" aria-hidden="true" />
        <span className="diag__name">
          <span>{source.label}</span>
          {detail && <small>{detail}</small>}
        </span>
        <span className="diag__state">{sourceState(source)}</span>
        <span className="diag__chev" aria-hidden="true"><ChevronRightIcon /></span>
      </button>
      {open && (
        <div className="diag__body" id={body}>
          {source.locations.length > 0 && (
            <>
              <h4>{d.locations}</h4>
              <ul className="diag__list">
                {source.locations.map((l) => (
                  <li key={`${l.label}-${l.path}`}>
                    <span className={`diag__found ${l.found ? "is-found" : ""}`}>{l.found ? d.found : d.notFound}</span>
                    <span className="diag__label">{l.label}</span>
                    <span className="path" title={l.path}>{l.path}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {source.skipped.length > 0 && (
            <>
              <h4>{source.id === "manual" ? d.missingExesTitle : d.skippedTitle}</h4>
              <ul className="diag__list">
                {source.skipped.map((k, i) => (
                  <li key={`${k.title}-${i}`}>
                    <span className="diag__label">{k.title}</span>
                    <span className="diag__why">{k.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {source.tools.length > 0 && (
            <>
              <h4>{d.toolsTitle}</h4>
              <p className="diag__why">{source.tools.join(", ")}</p>
            </>
          )}
          {source.error && <p className="diag__why is-error">{source.error}</p>}
          {!source.locations.length && !source.skipped.length && !source.tools.length && !source.error && <p className="diag__why">{d.nothing}</p>}
        </div>
      )}
    </li>
  );
}

export function DiagnosticPanel({ scan, onScan }: Props) {
  const [diag, setDiag] = useState<Diagnostic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [rereading, setRereading] = useState(false);
  const [copied, setCopied] = useState<{ text: string; error: boolean } | null>(null);
  const [showText, setShowText] = useState(false);

  const load = useCallback(() => {
    getDiagnostic()
      .then((d) => {
        setDiag(d);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, []);

  // Relu à chaque scan : ouvert pendant le premier scan, le panneau ne reste pas sur « Pas encore lu ».
  useEffect(load, [load, scan]);

  const reread = () => {
    setRereading(true);
    setCopied(null);
    scanLibrary()
      .then(onScan) // le nouveau scan relit le diagnostic
      .catch((e) => setError(String(e)))
      .finally(() => setRereading(false));
  };

  const copy = () => {
    if (!diag) return;
    navigator.clipboard
      .writeText(diag.report)
      .then(() => setCopied({ text: t.settings.diagnostic.copied, error: false }))
      .catch(() => {
        // Presse-papiers refusé : le texte reste sélectionnable à la main.
        setShowText(true);
        setCopied({ text: t.settings.diagnostic.copyFailed, error: true });
      });
  };

  const showLog = () => {
    setCopied(null);
    openLog().catch((e) => setError(String(e)));
  };

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const d = t.settings.diagnostic;
  if (!diag) {
    return error ? <p className="set__msg is-error" role="alert">{error}</p> : <p className="set__note">{d.loading}</p>;
  }
  const count = problems(diag);
  const absent = diag.sources.filter((s) => s.state === "absent");
  const row = (s: DiagSource) => <SourceRow key={s.id} source={s} open={open.has(s.id)} onToggle={() => toggle(s.id)} />;

  return (
    <div className="diag">
      <div className="set__row">
        <span className="set__text">
          <span>{count ? d.problems(count) : d.noError}</span>
          <small>
            Ludex {ludexVersion(diag.version)} · {diag.windows} · WebView2 {diag.webview ?? d.unknownWebview}
            {` · ${diag.scannedAt ? d.lastScan(relativeTime(diag.scannedAt)) : d.noScan}`}
          </small>
        </span>
        <div className="set__acts">
          <button type="button" className="btn-ghost set__small" data-nav disabled={rereading} onClick={reread}>
            {rereading ? d.reading : d.reread}
          </button>
          <button type="button" className="btn-ghost set__small" data-nav onClick={showLog}>{d.openLog}</button>
          <button type="button" className="btn-ghost set__small is-primary" data-nav onClick={copy}>{d.copy}</button>
        </div>
      </div>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
      {copied && <p className={`set__msg ${copied.error ? "is-error" : ""}`} role="status">{copied.text}</p>}
      {showText && <textarea className="diag__text" readOnly value={diag.report} aria-label={d.report} onFocus={(e) => e.currentTarget.select()} />}

      <ul className="diag__srcs" aria-label={d.launchers}>
        {diag.sources.filter((s) => s.state !== "absent").map(row)}
      </ul>
      {absent.length > 0 && (
        <details className="disk__list">
          <summary data-nav>{t.settings.sources.absentCount(absent.length)}</summary>
          <ul className="diag__srcs" aria-label={d.launchers}>{absent.map(row)}</ul>
        </details>
      )}

      <h4 className="diag__title">{d.services}</h4>
      <ul className="diag__srcs" aria-label={d.services}>
        {diag.services.map((s) => {
          const st = serviceState(s);
          return (
            <li key={s.id} className={`diag__src is-${st.tone}`}>
              <div className="diag__head is-static">
                <span className="diag__dot" aria-hidden="true" />
                <span className="diag__name">
                  <span>{s.label}</span>
                  <small>{s.host}</small>
                </span>
                <span className="diag__state" title={st.text}>{st.text}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <h4 className="diag__title">{t.settings.discord.appsTitle}</h4>
      <ul className="diag__srcs" aria-label={t.settings.discord.appsTitle}>
        {(() => {
          const st = discordState(diag.discord);
          return (
            <li className={`diag__src is-${st.tone}`}>
              <div className="diag__head is-static">
                <span className="diag__dot" aria-hidden="true" />
                <span className="diag__name">
                  <span>{t.settings.discord.diagName}</span>
                  <small>{t.settings.discord.diagDetail}</small>
                </span>
                <span className="diag__state" title={st.text}>{st.text}</span>
              </div>
            </li>
          );
        })()}
        {(() => {
          const st = gogDiagState(diag.gog);
          return (
            <li className={`diag__src is-${st.tone}`}>
              <div className="diag__head is-static">
                <span className="diag__dot" aria-hidden="true" />
                <span className="diag__name">
                  <span>{t.settings.accounts.diagName}</span>
                  <small>{t.settings.accounts.diagDetail}</small>
                </span>
                <span className="diag__state" title={st.text}>{st.text}</span>
              </div>
            </li>
          );
        })()}
        {(() => {
          const st = epicDiagState(diag.epic);
          return (
            <li className={`diag__src is-${st.tone}`}>
              <div className="diag__head is-static">
                <span className="diag__dot" aria-hidden="true" />
                <span className="diag__name">
                  <span>{t.settings.accounts.epicDiagName}</span>
                  <small>{t.settings.accounts.diagDetail}</small>
                </span>
                <span className="diag__state" title={st.text}>{st.text}</span>
              </div>
            </li>
          );
        })()}
        {(() => {
          const st = steamKeyDiagState(diag.steamKey);
          return (
            <li className={`diag__src is-${st.tone}`}>
              <div className="diag__head is-static">
                <span className="diag__dot" aria-hidden="true" />
                <span className="diag__name">
                  <span>{t.settings.accounts.steamDiagName}</span>
                  <small>{t.settings.accounts.diagDetail}</small>
                </span>
                <span className="diag__state" title={st.text}>{st.text}</span>
              </div>
            </li>
          );
        })()}
      </ul>
      <p className="set__note">
        {d.data} <span className="path" title={diag.dataDir}>{diag.dataDir}</span>
      </p>
    </div>
  );
}
