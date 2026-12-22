import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toggled } from "../lib/addGames";
import { findGames, type AddReport, type FoundGame } from "../lib/api";
import { t } from "../lib/i18n";
import { useDialog } from "./focus";
import { CheckIcon, CloseIcon, DownloadIcon, FileIcon, FolderIcon, SearchIcon } from "./Icons";

interface Props {
  onFiles: () => Promise<boolean>;
  onFolder: () => Promise<boolean>;
  onFound: (keys: string[]) => Promise<AddReport>;
  onClose: () => void;
}

export function AddGames({ onFiles, onFolder, onFound, onClose }: Props) {
  const [found, setFound] = useState<FoundGame[] | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"pick" | "search" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const tx = t.library.addGames;
  useDialog(rootRef, onClose);

  const run = (kind: "pick" | "search" | "add", task: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    task()
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(null));
  };
  const pick = (choose: () => Promise<boolean>) =>
    run("pick", async () => {
      if (await choose()) onClose();
    });
  const search = () =>
    run("search", async () => {
      setFound(await findGames());
      setChecked(new Set());
    });
  const add = () =>
    run("add", async () => {
      await onFound([...checked]);
      onClose();
    });
  const allChecked = !!found && found.length > 0 && checked.size === found.length;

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
      <div className="report__box" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="add-title">
        <header className="report__head">
          <h2 id="add-title">{tx.title}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.closeTitle} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <section className="report__way adds__way" aria-labelledby="add-files">
          <span className="adds__icon" aria-hidden><FileIcon /></span>
          <div>
            <h3 id="add-files">{tx.files}</h3>
            <p>{tx.filesHelp}</p>
          </div>
          <button type="button" className="btn-ghost set__small" disabled={busy !== null} onClick={() => pick(onFiles)}>{tx.filesBtn}</button>
        </section>
        <section className="report__way adds__way" aria-labelledby="add-folder">
          <span className="adds__icon" aria-hidden><FolderIcon /></span>
          <div>
            <h3 id="add-folder">{tx.folder}</h3>
            <p>{tx.folderHelp}</p>
          </div>
          <button type="button" className="btn-ghost set__small" disabled={busy !== null} onClick={() => pick(onFolder)}>{tx.folderBtn}</button>
        </section>
        <section className="report__way" aria-labelledby="add-search">
          <div className="adds__way">
            <span className="adds__icon" aria-hidden><SearchIcon /></span>
            <div>
              <h3 id="add-search">{tx.search}</h3>
              <p>{tx.searchHelp}</p>
            </div>
            <button type="button" className="btn-ghost set__small" disabled={busy !== null} onClick={search}>
              {busy === "search" ? tx.searching : found ? tx.searchAgain : tx.searchBtn}
            </button>
          </div>
          <p className="adds__state" role="status">{found && busy !== "search" ? (found.length ? tx.found(found.length) : tx.none) : ""}</p>
          {found && found.length > 0 && (
            <>
              <ul className="foot__list adds__list" aria-labelledby="add-search">
                {found.map((g) => (
                  <li key={g.key}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked.has(g.key)}
                      className={`move__target${checked.has(g.key) ? " is-on" : ""}`}
                      disabled={busy !== null}
                      onClick={() => setChecked((keys) => toggled(keys, g.key))}
                    >
                      <span className="adds__box" aria-hidden>{checked.has(g.key) && <CheckIcon />}</span>
                      <span className="foot__what">
                        <span className="foot__label"><b>{g.title}</b></span>
                        <span className="path" title={g.folder}>{g.folder}</span>
                      </span>
                      <span className="move__note">{g.engine}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="adds__acts">
                <button type="button" className="btn-ghost set__small is-primary" disabled={busy !== null || checked.size === 0} onClick={add}>
                  {busy === "add" ? tx.adding : tx.add(checked.size)}
                </button>
                <button type="button" className="btn-ghost set__small" disabled={busy !== null} onClick={() => setChecked(new Set(allChecked ? [] : found.map((g) => g.key)))}>
                  {allChecked ? tx.noneChecked : tx.all}
                </button>
              </div>
            </>
          )}
        </section>
        <p className="adds__drop"><DownloadIcon /><span>{tx.drop}</span></p>
        {error && <p className="set__msg is-error" role="alert">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
