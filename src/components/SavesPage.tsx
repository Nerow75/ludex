import { useCallback, useEffect, useMemo, useState } from "react";
import { chooseSavesDir, onSavesBackup, PLATFORM_LABEL, savesOverview, setAutoSaves, type Game, type SavesOverview } from "../lib/api";
import { formatBytes, relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { knownSavesSort, rememberSavesSort, SAVES_SORT_LABEL, SAVES_SORTS, sortSaves, type SavesSort } from "../lib/saves";
import { Cover } from "./Cover";
import { ChevronRightIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";
import { SavesPanel } from "./SavesPanel";
import { Switch } from "./SettingsView";
import { EmptyState } from "./States";

/**
 * Page « Sauvegardes » autonome : jeux de la bibliothèque dont des sauvegardes sont trouvées sur ce
 * PC ou déjà copiées, dossier des copies et copie automatique. Chaque jeu se déplie sur ses
 * emplacements et ses copies (même panneau que la fiche).
 */
export function SavesPage({ games }: { games: readonly Game[] }) {
  const [overview, setOverview] = useState<SavesOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState(knownSavesSort);
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const rows = useMemo(() => sortSaves(overview?.games ?? [], sort), [overview, sort]);
  const changeSort = (value: SavesSort) => {
    setSort(value);
    rememberSavesSort(value);
  };

  const reload = useCallback(() => {
    savesOverview()
      .then((o) => {
        setOverview(o);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    reload();
    const off = onSavesBackup(() => reload());
    return () => {
      off.then((f) => f());
    };
  }, [reload]);

  const chooseDir = async () => {
    try {
      if (await chooseSavesDir()) reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const toggleAuto = async (value: boolean) => {
    setOverview((o) => (o ? { ...o, auto: value } : o));
    try {
      await setAutoSaves(value);
    } catch (e) {
      setError(String(e));
      reload();
    }
  };

  return (
    <section className="saves-page" aria-label={t.fiche.saves.page}>
      <div className="bar">
        <h2>{t.fiche.saves.page}{overview && <span><span className="sr-only">, </span>{overview.games.length}</span>}</h2>
        {rows.length > 1 && (
          <select className="bar__select" data-nav-pad value={sort} aria-label={t.app.bar.sortLabel} onChange={(e) => changeSort(e.target.value as SavesSort)} onKeyDown={(e) => e.stopPropagation()}>
            {SAVES_SORTS.map((s) => <option key={s} value={s}>{SAVES_SORT_LABEL[s]}</option>)}
          </select>
        )}
        <button type="button" className="btn-ghost" data-nav onClick={chooseDir}>{t.fiche.saves.changeDir}</button>
      </div>
      {overview && (
        <div className="saves-page__settings">
          <p className="saves__note">
            {t.fiche.saves.copiesIn} <span className="path" title={overview.dir}>{overview.dir}</span>{t.fiche.saves.kept}
          </p>
          <Switch label={t.fiche.saves.auto} checked={overview.auto} onChange={toggleAuto} />
          {overview.status === "loading" && <p className="saves__note">{t.fiche.saves.loading}</p>}
          {overview.status === "unavailable" && <p className="saves__note">{t.fiche.saves.unavailable}</p>}
        </div>
      )}
      {error && <p className="saves__msg is-error" role="status">{error}</p>}
      {!overview && !error && <p className="saves__note">{t.fiche.saves.searching}</p>}
      {overview && overview.games.length === 0 && (
        <EmptyState title={t.fiche.saves.emptyTitle}>
          {t.fiche.saves.emptyText}
        </EmptyState>
      )}
      {overview && overview.games.length > 0 && (
        <ul className="saves-page__list">
          {rows.map((g) => {
            const game = byId.get(g.id);
            const expanded = open === g.id;
            return (
              <li key={g.id} data-game={game ? g.id : undefined} className={expanded ? "is-open" : undefined}>
                <button type="button" className="saves-page__row" data-nav aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.id)}>
                  {game ? <Cover game={game} className="hist__cover" /> : <span className="hist__cover recap__nocover" />}
                  <span className="saves-page__name">
                    <span className="saves-page__title">{g.title}</span>
                    {game && <span className="hist__meta"><LauncherIcon platform={game.platform} size={12} />{game.emulation?.systemName ?? PLATFORM_LABEL[game.platform]}</span>}
                  </span>
                  <span className={`saves-page__copies${g.copies > 0 ? "" : " is-none"}`}>
                    {t.fiche.saves.count(g.copies)}
                    {g.lastCopy ? t.fiche.saves.last(relativeTime(g.lastCopy)) : ""}
                  </span>
                  <span className="saves-page__size">{g.locations > 0 ? formatBytes(g.size) : t.fiche.saves.nothingHere}</span>
                  <ChevronRightIcon />
                </button>
                {expanded && <SavesPanel gameId={g.id} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
