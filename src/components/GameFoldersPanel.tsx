import { useEffect, useState } from "react";
import { folderOrigin } from "../lib/addGames";
import { addGameFolder, gameFolders, removeGameFolder, type FoldersUpdate, type GameFolder, type ScanResult } from "../lib/api";
import { t } from "../lib/i18n";

interface Props {
  scan: ScanResult | null;
  onScan: (scan: ScanResult) => void;
  onToast: (toast: { title: string; detail?: string }) => void;
  onMore: () => void;
}

export function GameFoldersPanel({ scan, onScan, onToast, onMore }: Props) {
  const [folders, setFolders] = useState<GameFolder[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.settings.gameFolders;

  useEffect(() => {
    let alive = true;
    gameFolders()
      .then((list) => alive && setFolders(list))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [scan]);

  const run = (call: () => Promise<FoldersUpdate | null>, done: { title: string; detail?: string }) => {
    setBusy(true);
    setError(null);
    call()
      .then((u) => {
        if (!u) return;
        setFolders(u.folders);
        onScan(u.scan);
        onToast(done);
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="set__group" aria-labelledby="set-folders">
      <h3 id="set-folders">{tx.title}</h3>
      <p className="set__note">{tx.note}</p>
      {folders?.length === 0 && <p className="set__note">{tx.none}</p>}
      {folders?.map((f) => (
        <div className="set__row" key={`${f.chosen}-${f.path}`}>
          <span className="set__text">
            <span className="path" title={f.path}>{f.path}</span>
            <small>{folderOrigin(f)}</small>
          </span>
          {f.chosen && (
            <button
              type="button"
              className="btn-ghost set__small"
              data-nav
              disabled={busy}
              aria-label={tx.removeLabel(f.path)}
              onClick={() => run(() => removeGameFolder(f.path), { title: tx.removed, detail: tx.removedDetail })}
            >
              {tx.remove}
            </button>
          )}
        </div>
      ))}
      <div className="set__row">
        <span />
        <div className="set__acts">
          <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={() => run(addGameFolder, { title: tx.added })}>{tx.add}</button>
          <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={onMore}>{tx.more}</button>
        </div>
      </div>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
    </section>
  );
}
