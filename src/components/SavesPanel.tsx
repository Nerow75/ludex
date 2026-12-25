import { useEffect, useRef, useState, type MouseEvent } from "react";
import { MAX_COPY_NAME, openSaveCopy, openSaveLocation, type BackupReason, type SavesCopy } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import { live, t } from "../lib/i18n";
import { PencilIcon, TrashIcon } from "./Icons";
import { markFocus, restoreFocus, type FocusMark } from "./focus";
import { InlineInput } from "./InlineInput";
import { copyTitle, useSaves } from "./useSaves";

const REASON: Record<BackupReason, string> = live(() => t.fiche.saves.reason);

const files = (n: number) => t.fiche.saves.files(n);

interface Props {
  gameId: string;
  /** Une partie est en cours : la restauration sera refusée côté Rust, et la liste relue à la fin. */
  playing?: boolean;
}

/** Sauvegardes d'un jeu : emplacements trouvés, copies, copie manuelle et restauration confirmée. */
export function SavesPanel({ gameId, playing = false }: Props) {
  const { saves, busy, message, fail, backup, restore: replace, keep, remove } = useSaves(gameId, playing);
  const [confirming, setConfirming] = useState<{ id: string; act: "restore" | "delete" } | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const text = t.fiche.saves;
  const opener = useRef<FocusMark>(null);
  const rememberOpener = (e: MouseEvent<HTMLElement>) => {
    if (e.target instanceof Element && !e.target.closest(".saves__confirm, input")) opener.current = markFocus();
  };
  useEffect(() => {
    if (!busy) restoreFocus(opener.current);
  }, [busy, naming, confirming]);
  const confirm = (copy: SavesCopy) => () => {
    const act = confirming?.act;
    setConfirming(null);
    void (act === "delete" ? remove(copy) : replace(copy));
  };
  const toggleKept = async (copy: SavesCopy) => {
    if (await keep(copy, !copy.kept, "")) setNaming(copy.kept ? null : copy.id);
  };
  const reveal = (open: Promise<void>) => open.catch(fail);

  if (!saves) return <p className="saves__note">{message?.text ?? t.fiche.saves.searching}</p>;
  const known = saves.name !== null;
  return (
    <div className="saves" onClickCapture={rememberOpener}>
      {saves.status === "loading" && !known && <p className="saves__note">{t.fiche.saves.loading}</p>}
      {saves.status === "unavailable" && !known && <p className="saves__note">{t.fiche.saves.unavailable}</p>}
      {saves.status === "ready" && !known && <p className="saves__note">{saves.emulator ? t.fiche.saves.unknownEmulator(saves.emulator) : t.fiche.saves.unknown}</p>}

      {known && (
        <section>
          <h4>{t.fiche.saves.onThisPc}</h4>
          {saves.locations.length === 0 ? (
            <p className="saves__note">{t.fiche.saves.none}</p>
          ) : (
            <ul className="saves__list">
              {saves.locations.map((l) => (
                <li key={l.path}>
                  <span className="path" title={l.path}>{l.path}</span>
                  <span className="saves__meta">{files(l.files)}, {formatBytes(l.size)}</span>
                  <button type="button" className="btn-ghost" data-nav title={t.fiche.saves.openPath(l.path)} onClick={() => reveal(openSaveLocation(gameId, l.path))}>
                    {t.fiche.saves.open}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {saves.registry && <p className="saves__note">{t.fiche.saves.registry}</p>}
          {saves.shared && <p className="saves__note">{t.fiche.saves.shared}</p>}
        </section>
      )}

      {saves.copies.length > 0 && (
        <section>
          <h4>{t.fiche.saves.copies}</h4>
          <ul className="saves__list">
            {saves.copies.map((c) => (
              <li key={c.id} className={c.kept ? "is-kept" : undefined}>
                <span className="saves__copy">
                  {naming === c.id ? (
                    <InlineInput
                      initial={c.name ?? ""}
                      maxLength={MAX_COPY_NAME}
                      label={text.nameLabel(formatDateTime(c.created))}
                      placeholder={text.namePlaceholder}
                      onSubmit={(name) => void keep(c, true, name)}
                      onDone={() => setNaming(null)}
                    />
                  ) : (
                    <span className="saves__name">{copyTitle(c)}</span>
                  )}
                  <span className="saves__meta">{c.name ? `${formatDateTime(c.created)}, ` : ""}{REASON[c.reason]}, {files(c.files)}, {formatBytes(c.size)}</span>
                </span>
                {confirming?.id === c.id ? (
                  <span
                    key="confirm"
                    className="saves__confirm"
                    onKeyDown={(e) => {
                      if (e.key !== "Escape") return;
                      e.preventDefault();
                      e.stopPropagation();
                      setConfirming(null);
                    }}
                  >
                    <span>{confirming.act === "delete" ? text.confirmDelete : saves.shared ? text.confirmShared : text.confirm}</span>
                    <button type="button" className={`btn-ghost${confirming.act === "delete" ? " btn-ghost--danger" : ""}`} data-nav disabled={busy} onClick={confirm(c)}>
                      {confirming.act === "delete" ? text.delete : text.restore}
                    </button>
                    <button type="button" className="btn-ghost" data-nav onClick={() => setConfirming(null)}>{text.cancel}</button>
                  </span>
                ) : (
                  <span key="tools" className="saves__tools">
                    {c.kept && (
                      <button type="button" className="btn-icon btn-icon--small" data-nav disabled={busy} aria-label={text.nameLabel(formatDateTime(c.created))} title={text.rename} onClick={() => setNaming(c.id)}>
                        <PencilIcon />
                      </button>
                    )}
                    <button type="button" className="chip" data-nav aria-pressed={c.kept} disabled={busy} title={c.kept ? text.releaseTitle : text.keepTitle} onClick={() => toggleKept(c)}>
                      {c.kept ? text.keptBadge : text.keepCopy}
                    </button>
                    <button type="button" className="btn-ghost" data-nav title={text.showCopy} onClick={() => reveal(openSaveCopy(gameId, c.id))}>{text.open}</button>
                    <button
                      type="button"
                      className="btn-ghost"
                      data-nav
                      disabled={busy || !known}
                      title={playing ? text.closeGame : undefined}
                      onClick={() => setConfirming({ id: c.id, act: "restore" })}
                    >
                      {text.restore}
                    </button>
                    <button type="button" className="btn-icon btn-icon--small" data-nav disabled={busy} aria-label={text.deleteLabel(copyTitle(c))} title={text.deleteTitle} onClick={() => setConfirming({ id: c.id, act: "delete" })}>
                      <TrashIcon />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="saves__acts">
        {known && (
          <button type="button" className="btn-ghost" disabled={busy || saves.locations.length === 0} onClick={backup}>
            {t.fiche.saves.backupNow}
          </button>
        )}
        {message && <span className={message.error ? "saves__msg is-error" : "saves__msg"} role="status">{message.text}</span>}
      </div>
      <p className="saves__note">
        {t.fiche.saves.copiesIn} <span className="path" title={saves.dir}>{saves.dir}</span>
        {saves.auto ? t.fiche.saves.autoOn : t.fiche.saves.autoOff}
      </p>
    </div>
  );
}
