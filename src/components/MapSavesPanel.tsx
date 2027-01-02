import { useEffect, useState } from "react";
import { mapSaveGames, type MapSaveGame, type ScanResult } from "../lib/api";
import { midSentence, splitOwned } from "../lib/gameMap";
import { t } from "../lib/i18n";

/** Liste des Paramètres : les jeux dont la carte se coche avec la sauvegarde, et ce qui reste à cocher à la main. */
export function MapSavesPanel({ scan }: { scan: ScanResult | null }) {
  const [games, setGames] = useState<MapSaveGame[]>([]);
  const [error, setError] = useState<string | null>(null);
  const tx = t.settings.maps;
  useEffect(() => {
    let alive = true;
    mapSaveGames()
      .then((list) => {
        if (!alive) return;
        setGames(list);
        setError(null);
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [scan]);

  const { mine, others } = splitOwned(games);
  const row = (game: MapSaveGame) => (
    <div className="set__row" key={game.map}>
      <span className="set__text">
        <span>{game.title}</span>
        <small>{game.byHand.length > 0 ? tx.byHand(game.byHand.map(midSentence)) : tx.all}</small>
        {game.limit && <small>{game.limit}</small>}
      </span>
    </div>
  );
  if (games.length === 0 && !error) return null;
  return (
    <section className="set__group" aria-labelledby="set-maps">
      <h3 id="set-maps">{tx.title}</h3>
      <p className="set__note">{tx.note}</p>
      {error && <p className="set__note" role="status">{error}</p>}
      {games.length > 0 && mine.length === 0 && <p className="set__note">{tx.none}</p>}
      {mine.map(row)}
      {others.length > 0 && (
        <details className="disk__list">
          <summary data-nav>{tx.others(others.length)}</summary>
          {others.map(row)}
        </details>
      )}
    </section>
  );
}
