import { useEffect, useState, type ReactNode } from "react";
import { gameScreen, restoreScreen, setGameScreen, type Game, type ScreenChoices, type ScreenPrefs } from "../lib/api";
import { t } from "../lib/i18n";
import { canSetHdr, hdrChoice, outputList, rateList, withHdr, type HdrChoice } from "../lib/screen";

export function ScreenPanel({ game, playing }: { game: Game; playing: boolean }) {
  const [choices, setChoices] = useState<ScreenChoices | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.fiche.screen;

  useEffect(() => {
    let alive = true;
    gameScreen(game.id)
      .then((c) => alive && setChoices(c))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [game.id, playing]);

  const run = (task: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    task()
      .catch((e) => setError(String(e)))
      .then(() => gameScreen(game.id))
      .then(setChoices)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  if (!choices) return <p className={error ? "strip__args-error" : "strip__args-help"} role={error ? "alert" : undefined}>{error ?? tx.loading}</p>;
  if (choices.refusal) return <p className="strip__args-help">{choices.refusal}</p>;

  const { prefs } = choices;
  const change = (next: ScreenPrefs) => run(() => setGameScreen(game.id, next));
  const rates = rateList(choices);
  const outputs = outputList(choices);
  return (
    <>
      <Choice label={tx.hdr} value={hdrChoice(prefs)} disabled={!canSetHdr(choices)} onChange={(v) => change(withHdr(prefs, v as HdrChoice))}>
        <option value="keep">{canSetHdr(choices) ? tx.keep : tx.noHdr}</option>
        <option value="on">{tx.on}</option>
        <option value="off">{tx.off}</option>
      </Choice>
      <Choice label={tx.rate} value={String(prefs.rate ?? "")} disabled={!rates.length} onChange={(v) => change({ ...prefs, rate: v ? Number(v) : undefined })}>
        <option value="">{tx.keep}</option>
        {rates.map(({ value, missing }) => (
          <option key={value} value={value}>{missing ? tx.missing(tx.hertz(value)) : tx.hertz(value)}</option>
        ))}
      </Choice>
      <Choice label={tx.output} value={prefs.output?.id ?? ""} disabled={!outputs.length} onChange={(v) => change({ ...prefs, output: outputs.find((o) => o.value.id === v)?.value })}>
        <option value="">{tx.keep}</option>
        {outputs.map(({ value, missing }) => (
          <option key={value.id} value={value.id}>{missing ? tx.missing(value.name) : value.name}</option>
        ))}
      </Choice>
      <p className="strip__args-help">{tx.help}</p>
      {choices.changed && (
        <button type="button" className="btn-ghost" data-nav disabled={busy} onClick={() => run(restoreScreen)}>{tx.restore}</button>
      )}
      {error && <p className="strip__args-error" role="alert">{error}</p>}
    </>
  );
}

function Choice({ label, value, disabled, onChange, children }: { label: string; value: string; disabled: boolean; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className="screen__row">
      <span className="fiche__label">{label}</span>
      <select className="pick" data-nav-pad value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()}>
        {children}
      </select>
    </label>
  );
}
