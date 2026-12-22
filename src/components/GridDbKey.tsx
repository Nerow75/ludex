import { useEffect, useState, type FormEvent } from "react";
import { gridDbKey, gridDbKeyPage, gridDbKeyRemove, gridDbKeySave } from "../lib/api";
import { t } from "../lib/i18n";

export function GridDbKey({ onSaved }: { onSaved: () => void }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.fiche.images.griddb;

  useEffect(() => {
    let alive = true;
    gridDbKey().then((v) => alive && setSaved(v.saved)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const run = (task: () => Promise<{ saved: boolean }>) => {
    setBusy(true);
    setError(null);
    task()
      .then((v) => {
        setSaved(v.saved);
        setDraft("");
        setOpen(false);
        onSaved();
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim() && !busy) run(() => gridDbKeySave(draft));
  };

  if (saved === null) return null;
  return (
    <div className="gimg__key">
      <p>
        {saved ? tx.on : tx.off}{" "}
        {saved ? (
          <button type="button" className="fiche__link" disabled={busy} onClick={() => run(gridDbKeyRemove)}>{tx.remove}</button>
        ) : (
          <button type="button" className="fiche__link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{tx.add}</button>
        )}
      </p>
      {!saved && open && (
        <form className="gimg__search" onSubmit={save}>
          <input
            type="password"
            className="inline-input"
            value={draft}
            maxLength={64}
            placeholder={tx.placeholder}
            aria-label={tx.label}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost set__small is-primary" disabled={busy || !draft.trim()}>{busy ? tx.checking : tx.save}</button>
          <button type="button" className="btn-ghost set__small" onClick={() => gridDbKeyPage().catch((e) => setError(String(e)))}>{tx.get}</button>
        </form>
      )}
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
    </div>
  );
}
