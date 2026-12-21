// Copies automatiques des données perso (section « Données » des Paramètres) : date de la dernière et
// choix d'un jour à restaurer. La page n'envoie que le jour ; l'aperçu et la confirmation sont ceux de l'import.
import { useEffect, useState } from "react";
import { dataCopies } from "../lib/api";
import { formatDay } from "../lib/format";
import { t } from "../lib/i18n";
import { copiesText } from "../lib/transfer";

interface Props {
  disabled: boolean;
  onPick: (day: string) => void;
}

export function DataCopies({ disabled, onPick }: Props) {
  const [days, setDays] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const load = () =>
    dataCopies()
      .then((list) => {
        setDays(list);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  useEffect(() => void load(), []);

  const open = () => {
    setPicking(true);
    void load(); // une copie a pu être faite depuis l'ouverture de la page
  };
  const pick = (day: string) => {
    setPicking(false);
    onPick(day);
  };

  const tx = t.settings.data;
  return (
    <>
      <div className="set__row">
        <span className="set__text">
          <span>{tx.copies}</span>
          <small>{error ?? `${tx.copiesHelp}${days ? ` ${copiesText(days)}` : ""}`}</small>
        </span>
        <button type="button" className="btn-ghost set__small" data-nav aria-expanded={picking} disabled={disabled || !days?.length} onClick={() => (picking ? setPicking(false) : open())}>
          {picking ? t.settings.cancel : tx.copiesRestore}
        </button>
      </div>
      {picking && (
        <div className="set__row" role="group" aria-label={tx.copiesPick}>
          <div className="set__acts set__acts--wrap">
            {days?.map((day, i) => (
              <button key={day} type="button" className="btn-ghost set__small" data-nav autoFocus={i === 0} disabled={disabled} onClick={() => pick(day)}>
                {formatDay(day)}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
