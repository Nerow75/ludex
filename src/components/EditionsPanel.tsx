import { useId, useMemo, useState, type CSSProperties } from "react";
import { addEditions, removeEditions, setCustomTheme, type Game, type SettingsInfo } from "../lib/api";
import { editionTheme, editionVars, type Edition, type Editions } from "../lib/editions";
import { t } from "../lib/i18n";
import { activeCustomTheme, applyCustomTheme, withThemeFade } from "../lib/theme";
import { previewCovers } from "../lib/themes";
import { CheckIcon } from "./Icons";
import { ThemeMini } from "./ThemeGallery";

interface Props {
  info: SettingsInfo;
  editions: Editions;
  setInfo: (info: SettingsInfo) => void;
  games: readonly Game[];
}

const miniStyle = (edition: Edition): CSSProperties => {
  const derived = editionTheme(edition);
  return { ...derived.vars, ...editionVars(edition), colorScheme: derived.scheme } as CSSProperties;
};

export function EditionsPanel({ info, editions, setInfo, games }: Props) {
  const tx = t.settings.editions;
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const covers = useMemo(() => previewCovers(games, 3), [games]);
  const cards = useMemo(() => editions.list.map((edition) => ({ edition, style: miniStyle(edition) })), [editions.list]);

  const choose = (edition: Edition) => {
    const next = info.customTheme === edition.id ? null : edition;
    setError(null);
    withThemeFade(() => applyCustomTheme(next));
    setCustomTheme(next?.id ?? null)
      .then(setInfo)
      .catch((e) => {
        setError(String(e));
        applyCustomTheme(activeCustomTheme(info));
      });
  };

  const run = (action: () => Promise<SettingsInfo | null>) => {
    setBusy(true);
    setError(null);
    action()
      .then((s) => s && setInfo(s))
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="set__row set__row--stack">
      <span className="set__text">
        <span id={id}>{tx.title}</span>
        <small>{editions.installed ? tx.help : tx.emptyHelp}</small>
      </span>
      {cards.length > 0 && (
        <div className="tgal__grid" role="radiogroup" aria-labelledby={id}>
          {cards.map(({ edition, style }) => (
            <button key={edition.id} type="button" role="radio" className="tcard" aria-checked={info.customTheme === edition.id} aria-label={edition.name} data-nav onClick={() => choose(edition)}>
              <span className="tcard__view">
                <ThemeMini covers={covers} style={style} className="tmini--edition" />
              </span>
              <span className="tcard__name">
                {edition.name}
                {info.customTheme === edition.id && <CheckIcon />}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="set__acts">
        <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={() => run(addEditions)}>{editions.installed ? tx.replace : tx.add}</button>
        {editions.installed && <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={() => run(removeEditions)}>{tx.remove}</button>}
      </div>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
    </div>
  );
}
