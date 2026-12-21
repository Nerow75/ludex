import { useEffect, useRef, useState } from "react";
import { applyPlaynite, cancelPlaynite, importPlaynite, type PlayniteDone, type PlayniteSummary } from "../lib/api";
import { t } from "../lib/i18n";
import { addedText, detailLines, hasNew } from "../lib/playnite";

interface Props {
  onImported: (done: Pick<PlayniteDone, "scan">) => void;
  onToast: (toast: { title: string; detail: string }) => void;
}

/** Ligne « Importer depuis Playnite » : lecture, aperçu sur place, puis confirmation. */
export function PlayniteImport({ onImported, onToast }: Props) {
  const [busy, setBusy] = useState<"read" | "apply" | null>(null);
  const [preview, setPreview] = useState<PlayniteSummary | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  pending.current = preview !== null;
  // Page quittée avant de confirmer : la bibliothèque gardée côté Rust est oubliée.
  useEffect(
    () => () => {
      if (pending.current) cancelPlaynite().catch(() => {});
    },
    [],
  );
  const tx = t.settings.playnite;

  const read = (pick: boolean) => {
    setBusy("read");
    setMsg(null);
    // `busy` retombe dans le même rendu que l'aperçu : un bouton désactivé ne prendrait pas le focus.
    importPlaynite(pick)
      .then((summary) => {
        setBusy(null);
        setPreview(summary);
      })
      .catch((e) => {
        setBusy(null);
        setPreview(null);
        setMsg({ text: String(e), error: true });
      });
  };

  const close = () => {
    setPreview(null);
    // Le bouton « Importer » revient à la place des choix : le focus le suit.
    requestAnimationFrame(() => button.current?.focus());
  };

  const drop = () => {
    cancelPlaynite().catch(() => {});
    close();
  };

  const apply = () => {
    setBusy("apply");
    applyPlaynite()
      .then((done) => {
        onImported(done);
        const added = addedText(done.summary);
        setMsg({ text: tx.imported(added, done.backup), error: false });
        onToast({ title: tx.importedToast, detail: added });
      })
      .catch((e) => setMsg({ text: String(e), error: true }))
      .finally(() => {
        setBusy(null);
        close();
      });
  };

  const fresh = preview !== null && hasNew(preview);
  const other = (
    <button type="button" className="btn-ghost set__small" data-nav disabled={busy !== null} onClick={() => read(true)}>{tx.otherFolder}</button>
  );
  return (
    <>
      <div className="set__row">
        <span className="set__text">
          <span>{tx.title}</span>
          <small aria-live="polite">{!preview ? tx.help : fresh ? tx.preview(preview.total, addedText(preview)) : tx.nothingNew(preview.total)}</small>
        </span>
        {!preview ? (
          <div className="set__acts">
            {msg?.error && other}
            <button ref={button} type="button" className="btn-ghost set__small" data-nav disabled={busy !== null} onClick={() => read(false)}>
              {busy === "read" ? t.settings.data.reading : t.settings.data.importBtn}
            </button>
          </div>
        ) : (
          <div className="set__acts">
            {fresh && (
              <button type="button" className="btn-ghost set__small is-primary" data-nav autoFocus disabled={busy !== null} onClick={apply}>
                {busy === "apply" ? t.settings.data.importing : tx.add}
              </button>
            )}
            {other}
            <button type="button" className="btn-ghost set__small" data-nav autoFocus={!fresh} disabled={busy !== null} onClick={drop}>{t.settings.cancel}</button>
          </div>
        )}
      </div>
      {preview && [...detailLines(preview), ...(fresh ? [tx.rules] : [])].map((line) => <p key={line} className="set__note">{line}</p>)}
      {msg && <p className={`set__msg ${msg.error ? "is-error" : ""}`} role="status">{msg.text}</p>}
    </>
  );
}
