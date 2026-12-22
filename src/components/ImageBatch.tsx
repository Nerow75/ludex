import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { placeImages, type ArtKind, type Game, type ImageBatch as Batch } from "../lib/api";
import { ART_KINDS, batchRows, doubled, toPlace } from "../lib/gameImages";
import { t } from "../lib/i18n";
import { useDialog } from "./focus";
import { CloseIcon } from "./Icons";

interface Props {
  batch: Batch;
  games: readonly Game[];
  onDone: (count: number) => void;
  onClose: () => void;
}

export function ImageBatch({ batch, games, onDone, onClose }: Props) {
  const [rows, setRows] = useState(() => batchRows(batch.images));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>(() => batch.refused.map((r) => t.app.toast.refused(r.name, r.reason)));
  const rootRef = useRef<HTMLDivElement>(null);
  const tx = t.fiche.images;
  useDialog(rootRef, onClose);

  const sorted = useMemo(() => [...games].sort((a, b) => a.title.localeCompare(b.title)), [games]);
  const twice = doubled(rows);
  const ready = toPlace(rows);
  const change = (index: number, patch: { gameId?: string | null; kind?: ArtKind }) => setRows((all) => all.map((r) => (r.index === index ? { ...r, ...patch } : r)));

  const place = () => {
    setBusy(true);
    placeImages(ready)
      .then((result) => {
        if (result.done) onDone(result.done);
        if (result.refused.length) setErrors(result.refused.map((r) => t.app.toast.refused(r.name, r.reason)));
        else onClose();
      })
      .catch((e) => setErrors([String(e)]))
      .finally(() => setBusy(false));
  };

  return createPortal(
    <div
      className="report"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="report__box gimg" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="batch-title">
        <header className="report__head">
          <h2 id="batch-title">{tx.batchTitle}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.closeTitle} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <p className="set__note">{tx.batchHelp}</p>
        <ul className="gimg__batch">
          {batch.images.map((image) => {
            const row = rows[image.index];
            return (
              <li key={image.index}>
                <span className={`gimg__frame gimg__frame--${row.kind}`}><img src={image.url} alt="" loading="lazy" draggable={false} /></span>
                <span className="gimg__file">
                  <span className="path" title={image.name}>{image.name}</span>
                  {twice.has(image.index) && <small className="is-error">{tx.twice}</small>}
                </span>
                <select className="bar__select" value={row.gameId ?? ""} disabled={busy} aria-label={tx.gameFor(image.name)} onChange={(e) => change(image.index, { gameId: e.target.value || null })}>
                  <option value="">{tx.noGame}</option>
                  {sorted.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
                </select>
                <select className="bar__select" value={row.kind} disabled={busy} aria-label={tx.kindFor(image.name)} onChange={(e) => change(image.index, { kind: e.target.value as ArtKind })}>
                  {ART_KINDS.map((k) => <option key={k} value={k}>{tx.kinds[k]}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
        {errors.map((e) => <p key={e} className="set__msg is-error" role="alert">{e}</p>)}
        <div className="gimg__acts">
          <button type="button" className="btn-ghost set__small is-primary" disabled={busy || ready.length === 0} onClick={place}>{busy ? tx.working : tx.place(ready.length)}</button>
          <button type="button" className="btn-ghost set__small" disabled={busy} onClick={onClose}>{tx.cancel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
