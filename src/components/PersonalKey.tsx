import { useEffect, useState, type FormEvent } from "react";

export interface KeyTexts {
  on: string;
  off: string;
  add: string;
  remove: string;
  label: string;
  placeholder: string;
  save: string;
  checking: string;
  get: string;
}

export interface KeyCalls {
  read: () => Promise<{ saved: boolean }>;
  save: (key: string) => Promise<{ saved: boolean }>;
  remove: () => Promise<{ saved: boolean }>;
  page: () => Promise<void>;
}

export function PersonalKey({ texts: tx, calls, maxLength, onSaved }: { texts: KeyTexts; calls: KeyCalls; maxLength: number; onSaved?: () => void }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    calls.read().then((v) => alive && setSaved(v.saved)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [calls]);

  const run = (task: () => Promise<{ saved: boolean }>) => {
    setBusy(true);
    setError(null);
    task()
      .then((v) => {
        setSaved(v.saved);
        setDraft("");
        setOpen(false);
        onSaved?.();
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim() && !busy) run(() => calls.save(draft));
  };

  if (saved === null) return null;
  return (
    <div className="gimg__key">
      <p>
        {saved ? tx.on : tx.off}{" "}
        {saved ? (
          <button type="button" className="fiche__link" data-nav disabled={busy} onClick={() => run(calls.remove)}>{tx.remove}</button>
        ) : (
          <button type="button" className="fiche__link" data-nav aria-expanded={open} onClick={() => setOpen((o) => !o)}>{tx.add}</button>
        )}
      </p>
      {!saved && open && (
        <form className="gimg__search" onSubmit={save}>
          <input
            type="password"
            className="inline-input"
            data-nav
            value={draft}
            maxLength={maxLength}
            placeholder={tx.placeholder}
            aria-label={tx.label}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost set__small is-primary" data-nav disabled={busy || !draft.trim()}>{busy ? tx.checking : tx.save}</button>
          <button type="button" className="btn-ghost set__small" data-nav onClick={() => calls.page().catch((e) => setError(String(e)))}>{tx.get}</button>
        </form>
      )}
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
    </div>
  );
}
