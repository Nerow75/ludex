import { useCallback, useEffect, useState } from "react";
import { localInstall, localOwned, onLocalOwned, type LocalOwnedGame, type LocalOwnedLibrary, type LocalStore } from "../lib/api";
import { t } from "../lib/i18n";
import { elsewhereNote, localNote, localSummary, storeName } from "../lib/notInstalled";
import type { SectionContext } from "../lib/sections";
import { Tile } from "./GogView";
import { LauncherIcon } from "./LauncherIcon";

interface Props {
  store: LocalStore;
  ctx: SectionContext;
  hideAbsent: boolean;
  onCount: (store: LocalStore, n: number | null) => void;
}

export function LocalStoreGroup({ store, ctx, hideAbsent, onCount }: Props) {
  const [lib, setLib] = useState<LocalOwnedLibrary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const l = t.library.localStore;
  const name = storeName(store);
  const installedCount = ctx.games.filter((x) => x.platform === store).length;

  const load = useCallback(() => {
    setBusy(true);
    return localOwned(store)
      .then((next) => {
        setLib(next);
        setError(null);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setBusy(false));
  }, [store]);

  useEffect(() => {
    load();
  }, [load, installedCount]);

  useEffect(() => {
    const off = onLocalOwned(load);
    return () => {
      off.then((stop) => stop()).catch(() => {});
    };
  }, [load]);

  useEffect(() => {
    if (lib) onCount(store, lib.state === "absent" ? null : lib.games.length);
  }, [lib, store, onCount]);

  const install = async (game: LocalOwnedGame) => {
    setError(null);
    setInfo(null);
    try {
      await localInstall(store, game.id);
      setInfo(l.opened(name, game.title));
    } catch (err) {
      setError(String(err));
    }
  };

  if (hideAbsent && !error && (!lib || lib.state === "absent")) return null;

  const ready = lib?.state === "ready";
  const note = lib && localNote(lib);
  const elsewhere = lib && elsewhereNote(lib);
  const titleId = `ni-${store}`;
  return (
    <section className="ni__group" aria-labelledby={titleId}>
      <div className="ni__head">
        <h3 id={titleId} className="with-icon">
          <LauncherIcon platform={store} size={18} />
          {name}
          {ready && (
            <span className="ni__count">
              <span className="sr-only">, </span>
              {lib.games.length}
            </span>
          )}
        </h3>
        {lib && lib.state !== "absent" && (
          <button type="button" className="btn-ghost" data-nav disabled={busy} onClick={load}>
            {busy ? l.loading(name) : t.library.gog.refresh}
          </button>
        )}
      </div>

      {!lib && !error && <p className="wishes__note" role="status">{l.loading(name)}</p>}
      {error && <p className="wishes__msg" role="alert">{error}</p>}
      {info && <p className="wishes__note" role="status">{info}</p>}
      {note && <p className="wishes__note">{note}</p>}

      {ready && (
        <>
          <p className="wishes__note">
            {localSummary(lib)} {l.source[store]}
          </p>
          {elsewhere && <p className="wishes__note">{elsewhere}</p>}
          {lib.games.length > 0 && <p className={`wishes__note${lib.launcher ? "" : " ni__warn"}`}>{lib.launcher ? l.hint[store] : l.noLauncher(name)}</p>}
          {lib.games.length > 0 && (
            <ul className="wishes__list" aria-label={l.list(name)}>
              {lib.games.map((game) => (
                <li key={game.id} className="wish gog__row">
                  <div className="wish__main">
                    <Tile key={game.imageUrl} url={game.imageUrl} />
                    <div className="wish__text">
                      <span className="wish__title">{game.title}</span>
                    </div>
                  </div>
                  <div className="wish__actions">
                    <button
                      type="button"
                      className="btn-ghost"
                      data-nav
                      disabled={!lib.launcher}
                      onClick={() => install(game)}
                      aria-label={l.installLabel(name, game.title)}
                    >
                      {l.install(name)}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
