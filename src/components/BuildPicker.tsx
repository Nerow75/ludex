import { useEffect, useState } from "react";
import { buildSummary, canChoose } from "../lib/addGames";
import { gameBuilds, type BuildChoices, type Game } from "../lib/api";
import { t } from "../lib/i18n";
import { FileIcon } from "./Icons";

interface Props {
  game: Game;
  onChoose: (game: Game, key: string | null) => Promise<void>;
}

export function BuildPicker({ game, onChoose }: Props) {
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<BuildChoices | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.fiche.builds;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    gameBuilds(game.id)
      .then((c) => alive && setChoices(c))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [open, game.id, game.version, game.builds, game.launchLabel]);

  const choose = (key: string | null) => {
    setBusy(true);
    setError(null);
    onChoose(game, key)
      .then(() => setOpen(false))
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  const automatic = choices?.automatic ?? null;
  return (
    <div className="fiche__block">
      <p className="fiche__label" role="heading" aria-level={3}>{tx.title}</p>
      <button type="button" data-nav className="strip__note strip__args" aria-expanded={open} title={tx.change} onClick={() => setOpen((o) => !o)}>
        <FileIcon />
        <span>{buildSummary(game)}</span>
      </button>
      {open && !choices && !error && <p className="strip__args-help">{tx.loading}</p>}
      {open && choices && !canChoose(choices) && <p className="strip__args-help">{tx.single}</p>}
      {open && choices && canChoose(choices) && (
        <ul className="foot__list builds" role="radiogroup" aria-label={tx.list}>
          {automatic !== null && (
            <Row label={tx.automatic} detail={tx.automaticHelp} chosen={automatic} disabled={busy} onChoose={() => choose(null)} />
          )}
          {choices.list.map((c) => (
            <Row key={c.key} label={c.label} detail={c.detail} chosen={c.current && automatic !== true} disabled={busy} onChoose={() => choose(c.key)} />
          ))}
        </ul>
      )}
      {error && <p className="strip__args-error" role="alert">{error}</p>}
    </div>
  );
}

function Row({ label, detail, chosen, disabled, onChoose }: { label: string; detail: string; chosen: boolean; disabled: boolean; onChoose: () => void }) {
  return (
    <li>
      <button type="button" role="radio" aria-checked={chosen} className={`move__target${chosen ? " is-on" : ""}`} data-nav disabled={disabled} onClick={onChoose}>
        <span className="foot__what">
          <span className="foot__label"><b>{label}</b></span>
          {detail !== label && <span className="path" title={detail}>{detail}</span>}
        </span>
      </button>
    </li>
  );
}
