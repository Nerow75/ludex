import { useEffect, useMemo, useState } from "react";
import { MAX_TITLE, PLATFORM_LABEL, type Game } from "../lib/api";
import { formatPlaytime, relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { linkCandidates, platformsLabel, versionLabel } from "../lib/versions";
import { Cover } from "./Cover";
import { LauncherIcon } from "./LauncherIcon";
import { CloseIcon, PlusIcon } from "./Icons";
import { markFocus, restoreFocus } from "./focus";

interface SwitchProps {
  game: Game;
  onChoose: (game: Game, id: string) => void;
}

export function VersionSwitch({ game, onChoose }: SwitchProps) {
  const versions = game.versions;
  if (!versions) return null;
  return (
    <div className="seg versions__switch" role="radiogroup" aria-label={t.fiche.versions.choose}>
      {versions.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          data-nav
          aria-checked={v.id === game.id}
          title={t.fiche.versions.chooseTitle(versionLabel(v, versions))}
          onClick={() => onChoose(game, v.id)}
        >
          <LauncherIcon platform={v.platform} />
          {versionLabel(v, versions)}
        </button>
      ))}
    </div>
  );
}

interface PanelProps {
  game: Game;
  cards: readonly Game[];
  linking: boolean;
  onLinking: (open: boolean) => void;
  onSeparate: (game: Game, id: string) => void;
  onLink: (game: Game, other: Game) => void;
}

export function VersionsPanel({ game, cards, linking, onLinking, onSeparate, onLink }: PanelProps) {
  const text = t.fiche.versions;
  const versions = game.versions;
  return (
    <div className="fiche__block">
      <div className="fiche__row">
        <p className="fiche__label" role="heading" aria-level={3}>{text.title}</p>
        {linking && <button type="button" className="fiche__link" data-nav onClick={() => onLinking(false)}>{t.fiche.close}</button>}
      </div>
      {versions && (
        <ul className="versions">
          {versions.map((v) => {
            const label = versionLabel(v, versions);
            return (
              <li key={v.id} className="versions__row">
                <LauncherIcon platform={v.platform} />
                <span className="versions__text">
                  <b>{label}</b>
                  <small title={v.note ?? undefined}>
                    {formatPlaytime(v.playtimeMinutes)}
                    {v.lastPlayed ? ` · ${relativeTime(v.lastPlayed)}` : ""}
                    {v.note && v.id !== game.id ? ` · ${v.note}` : ""}
                  </small>
                </span>
                <button
                  type="button"
                  className="btn-icon btn-icon--small"
                  data-nav
                  aria-label={text.separate(label)}
                  title={text.separateTitle}
                  onClick={() => onSeparate(game, v.id)}
                >
                  <CloseIcon />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {linking ? (
        <LinkPicker game={game} cards={cards} onLink={onLink} onDone={() => onLinking(false)} />
      ) : (
        <button type="button" className="chip chip--add versions__add" data-nav onClick={() => onLinking(true)}>
          <PlusIcon />{text.link}
        </button>
      )}
    </div>
  );
}

function LinkPicker({ game, cards, onLink, onDone }: { game: Game; cards: readonly Game[]; onLink: PanelProps["onLink"]; onDone: () => void }) {
  const text = t.fiche.versions;
  const [query, setQuery] = useState("");
  const [opener] = useState(markFocus);
  const found = useMemo(() => linkCandidates(cards, game, query), [cards, game, query]);
  const [picked, setPicked] = useState(0);
  useEffect(() => setPicked(0), [query]);
  const current = Math.min(picked, found.length - 1);
  const link = (other: Game) => {
    onLink(game, other);
    onDone();
    restoreFocus(opener);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setPicked(Math.max(0, Math.min(found.length - 1, current + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && found[current]) {
      e.preventDefault();
      link(found[current]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onDone();
      restoreFocus(opener);
    }
  };
  return (
    <>
      <input
        className="inline-input strip__note-input"
        value={query}
        maxLength={MAX_TITLE}
        autoFocus
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls="versions-found"
        aria-activedescendant={found[current] ? `versions-${found[current].id}` : undefined}
        aria-label={text.search(game.title)}
        placeholder={text.placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div id="versions-found" className="versions" role="listbox" aria-label={text.found}>
        {found.map((g, i) => (
          <button
            key={g.id}
            id={`versions-${g.id}`}
            type="button"
            role="option"
            data-nav
            aria-selected={i === current}
            className="versions__pick"
            onMouseMove={() => setPicked(i)}
            onClick={() => link(g)}
          >
            <Cover game={g} className="versions__cover" />
            <span className="versions__text">
              <b>{g.title}</b>
              <small>{g.versions ? platformsLabel(g) : g.emulation?.systemName ?? PLATFORM_LABEL[g.platform]}</small>
            </span>
          </button>
        ))}
      </div>
      {found.length === 0 && <p className="strip__args-help">{query.trim() ? text.none : text.type}</p>}
      <p className="strip__args-help">{text.help}</p>
    </>
  );
}
