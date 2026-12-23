import { useId, useMemo, type CSSProperties } from "react";
import { ACCENTS, OWN_ACCENT_THEMES, THEME_LABEL, type Accent, type Game, type Theme } from "../lib/api";
import { t } from "../lib/i18n";
import { previewCovers, THEME_FAMILIES } from "../lib/themes";
import { CheckIcon } from "./Icons";

const COVERS = 3;

interface MiniProps {
  theme?: Theme;
  accent?: Accent;
  covers: readonly string[];
  style?: CSSProperties;
  className?: string;
}

export function ThemeMini({ theme, accent, covers, style, className = "" }: MiniProps) {
  const tint = accent && accent !== ACCENTS[0] && theme && !OWN_ACCENT_THEMES.includes(theme) ? accent : undefined;
  return (
    <span className={`tmini ${className}`} data-theme={theme} data-accent={tint} style={style} aria-hidden>
      <span className="tmini__side">
        <i className="is-brand" />
        <i className="is-on" />
        <i />
        <i />
      </span>
      <span className="tmini__main">
        <span className="tmini__title">Ludex</span>
        <span className="tmini__covers">
          {Array.from({ length: COVERS }, (_, i) => (
            <span key={i} className="tmini__cover">{covers[i] && <img src={covers[i]} alt="" loading="lazy" draggable={false} />}</span>
          ))}
        </span>
        <span className="tmini__bar">
          <i className="is-play" />
          <i className="is-chip" />
          <i className="is-switch" />
        </span>
      </span>
    </span>
  );
}

interface Props {
  value: Theme | null;
  accent: Accent;
  games: readonly Game[];
  onChange: (theme: Theme) => void;
  labelledBy: string;
  strip?: boolean;
}

export function ThemeGallery({ value, accent, games, onChange, labelledBy, strip = false }: Props) {
  const tx = t.settings.gallery;
  const id = useId();
  const covers = useMemo(() => previewCovers(games, COVERS), [games]);
  return (
    <div className={`tgal ${strip ? "tgal--strip" : ""}`} role="radiogroup" aria-labelledby={labelledBy}>
      {THEME_FAMILIES.map((family) => (
        <div key={family.id} className="tgal__family" role="group" aria-labelledby={`${id}-family-${family.id}`}>
          <span id={`${id}-family-${family.id}`} className="tgal__name">{tx.families[family.id]}</span>
          <div className="tgal__grid">
            {family.themes.map((th) => (
              <button
                key={th}
                type="button"
                role="radio"
                className="tcard"
                aria-checked={value === th}
                aria-label={THEME_LABEL[th]}
                aria-describedby={`${id}-${th}`}
                data-nav
                onClick={() => onChange(th)}
              >
                <span className="tcard__view">
                  {th === "system" ? (
                    <>
                      <ThemeMini theme="light" accent={accent} covers={covers} />
                      <ThemeMini theme="dark" accent={accent} covers={covers} className="tmini--half" />
                    </>
                  ) : (
                    <ThemeMini theme={th} accent={accent} covers={covers} />
                  )}
                </span>
                <span className="tcard__name">
                  {THEME_LABEL[th]}
                  {value === th && <CheckIcon />}
                </span>
                <small id={`${id}-${th}`}>{tx.notes[th]}</small>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
