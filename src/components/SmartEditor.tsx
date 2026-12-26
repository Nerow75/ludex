import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MAX_COLLECTION_NAME, MOOD_LABEL, MOODS, PLATFORM_LABEL, PLATFORMS, type Game, type SmartRules } from "../lib/api";
import { genreLabel } from "../lib/format";
import { t } from "../lib/i18n";
import { libraryGenres, libraryTags, STATUS_CHOICES, STATUS_FILTER_LABEL } from "../lib/library";
import { SCORE_FLOORS, scoreFloorLabel } from "../lib/review";
import { hasRules, parseHours, PLAYED, rulesSummary, picked, suggestedName, toggled } from "../lib/smart";
import { mindOf, rulesOf, understand } from "../lib/understand";
import { SparkIcon } from "./Icons";
import { markFocus, restoreFocus } from "./focus";
import { LauncherIcon } from "./LauncherIcon";
import { PickChip } from "./PickChip";

/** Collection automatique en cours d'écriture ; `id` nul : pas encore créée. */
export interface SmartDraft {
  id: string | null;
  name: string;
  rules: SmartRules;
}

interface Props {
  draft: SmartDraft;
  /** Bibliothèque entière : genres, tags et launchers proposés. */
  games: Game[];
  /** Jeux qui remplissent les critères, affichés en dessous. */
  count: number;
  saving: boolean;
  onChange: (draft: SmartDraft) => void;
  /** Nom définitif (celui proposé si le champ est vide). */
  onSave: (name: string) => void;
  onCancel: () => void;
}

/** Valeurs choisies absentes de la bibliothèque (jeu désinstallé) : gardées à l'écran, sinon on ne pourrait plus les retirer. */
const withChosen = (names: string[], chosen: string[]) => [...names, ...chosen.filter((c) => !names.includes(c))];

/**
 * Éditeur d'une collection automatique, au-dessus de la grille qui montre en direct les jeux
 * trouvés. Entrée dans un champ enregistre, Échap annule.
 */
export function SmartEditor({ draft, games, count, saving, onChange, onSave, onCancel }: Props) {
  const text = t.app.smart;
  const { rules } = draft;
  const [min, setMin] = useState(rules.storyMin?.toString() ?? "");
  const [max, setMax] = useState(rules.storyMax?.toString() ?? "");
  const [opener] = useState(markFocus);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);

  const shown = useMemo(() => games.filter((g) => !g.hidden), [games]);
  const genres = useMemo(() => libraryGenres(shown).map((g) => g.name), [shown]);
  const tags = useMemo(() => libraryTags(shown), [shown]);
  const shownGenres = withChosen(genres, [...rules.genres, ...rules.notGenres]);
  const usedTags = [...rules.tags, ...rules.notTags];
  const platforms = PLATFORMS.filter((p) => rules.platforms.includes(p) || shown.some((g) => g.platform === p));

  const set = (patch: Partial<SmartRules>) => onChange({ ...draft, rules: { ...rules, ...patch } });
  const ready = hasRules(rules) && !saving;
  const proposed = suggestedName(rules);
  const described = useMemo(() => {
    const intent = draft.name.trim() ? understand(draft.name, mindOf(games)) : null;
    const wanted = intent && rulesOf(intent);
    return wanted && JSON.stringify(wanted) !== JSON.stringify(rules) ? wanted : null;
  }, [draft.name, games, rules]);
  const applyDescribed = () => {
    if (!described) return;
    setMin(described.storyMin?.toString() ?? "");
    setMax(described.storyMax?.toString() ?? "");
    onChange({ ...draft, rules: described });
    nameRef.current?.focus();
  };
  const save = () => {
    if (ready) onSave(draft.name.trim() || proposed);
  };

  const cancel = () => {
    onCancel();
    restoreFocus(opener);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
    if (e.key === "Escape") {
      e.stopPropagation();
      cancel();
    } else if (field) {
      e.stopPropagation(); // pas de raccourci global pendant la saisie
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
        e.preventDefault();
        save();
      }
    }
  };

  const row = (label: string, children: ReactNode) => (
    <div className="smart__row" role="group" aria-label={label}>
      <span className="smart__label" aria-hidden="true">{label}</span>
      <div className="smart__choices">{children}</div>
    </div>
  );
  const chip = (key: string, label: ReactNode, pressed: boolean, onClick: () => void) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{label}</button>
  );
  function pick<T extends string>(value: T, label: string, kept: readonly T[], excluded: readonly T[], change: (kept: T[], excluded: T[]) => void) {
    const click = (on: "keep" | "exclude") => () => change(...picked(kept, excluded, value, on));
    return <PickChip key={value} label={label} kept={kept.includes(value)} excluded={excluded.includes(value)} onKeep={click("keep")} onExclude={click("exclude")} />;
  }
  const hours = (label: string, value: string, change: (v: string) => void) => (
    <input
      className="inline-input smart__hours"
      inputMode="numeric"
      maxLength={3}
      value={value}
      aria-label={label}
      autoComplete="off"
      onChange={(e) => change(e.target.value.replace(/\D/g, ""))}
    />
  );

  return (
    <section className="smart" aria-label={text.editor} onKeyDown={onKeyDown}>
      <div className="smart__head">
        <input
          ref={nameRef}
          className="inline-input smart__name"
          value={draft.name}
          maxLength={MAX_COLLECTION_NAME}
          aria-label={text.name}
          placeholder={proposed || text.name}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
        <span className="smart__count" role="status">{hasRules(rules) ? text.count(count) : text.none}</span>
        <button type="button" className="btn-ghost" onClick={cancel}>{text.cancel}</button>
        <button type="button" className="btn-ghost smart__save" disabled={!ready} onClick={save}>{draft.id ? text.save : text.create}</button>
      </div>
      <p className="smart__hint">{text.hint}</p>
      {described && (
        <div className="smart__row">
          <span className="smart__label">{t.app.understood.lead}</span>
          <div className="smart__choices">
            <button type="button" className="chip" onClick={applyDescribed}><SparkIcon />{text.useDescribed(rulesSummary(described).join(" · "))}</button>
          </div>
        </div>
      )}
      {shownGenres.length > 0 &&
        row(text.genres, shownGenres.map((g) => pick(g, genreLabel(g), rules.genres, rules.notGenres, (genres, notGenres) => set({ genres, notGenres }))))}
      {row(text.moods, MOODS.map((m) => pick(m, MOOD_LABEL[m], rules.moods, rules.notMoods, (moods, notMoods) => set({ moods, notMoods }))))}
      {row(text.played, PLAYED.map((p) => chip(p, t.common.smart.played[p], rules.played === p, () => set({ played: rules.played === p ? null : p }))))}
      {row(
        text.story,
        <span className="smart__story">
          {text.storyFrom}
          {hours(text.storyMin, min, (v) => {
            setMin(v);
            set({ storyMin: parseHours(v) });
          })}
          {text.storyTo}
          {hours(text.storyMax, max, (v) => {
            setMax(v);
            set({ storyMax: parseHours(v) });
          })}
          {text.storyUnit}
        </span>,
      )}
      {row(
        text.score,
        SCORE_FLOORS.map((s) => chip(`score-${s}`, scoreFloorLabel(s), rules.scoreMin === s, () => set({ scoreMin: rules.scoreMin === s ? null : s }))),
      )}
      {row(
        text.statuses,
        STATUS_CHOICES.map((s) => pick(s, STATUS_FILTER_LABEL[s], rules.statuses, rules.notStatuses, (statuses, notStatuses) => set({ statuses, notStatuses }))),
      )}
      {platforms.length > 1 &&
        row(
          text.platforms,
          platforms.map((p) => chip(p, <><LauncherIcon platform={p} />{PLATFORM_LABEL[p]}</>, rules.platforms.includes(p), () => set({ platforms: toggled(rules.platforms, p) }))),
        )}
      {(tags.length > 0 || usedTags.length > 0) &&
        row(
          text.tags,
          <>
            {usedTags.map((tag) => pick(tag, tag, rules.tags, rules.notTags, (tags, notTags) => set({ tags, notTags })))}
            <select className="pick smart__tags" aria-label={text.addTag} value="" onChange={(e) => e.target.value && set({ tags: [...rules.tags, e.target.value] })}>
              <option value="">{text.addTag}</option>
              {tags.filter((c) => !usedTags.includes(c.name)).map(({ name, count }) => (
                <option key={name} value={name}>{t.app.bar.choice(name, count)}</option>
              ))}
            </select>
          </>,
        )}
    </section>
  );
}
