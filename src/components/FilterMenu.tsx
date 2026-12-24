import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MOOD_LABEL, type Mood } from "../lib/api";
import { genreLabel } from "../lib/format";
import { gamesCount } from "../lib/a11y";
import { formatNumber, t } from "../lib/i18n";
import { filterCount, NO_FACETS, STATUS_FILTER_LABEL, STATUS_FILTERS, type Facets, type StatusFilter } from "../lib/library";
import { scoreFilterLabel, type ScoreFilter } from "../lib/review";
import { spatialNext, type Direction } from "../lib/spatial";
import { SlidersIcon } from "./Icons";

interface Choice {
  name: string;
  count: number;
}

interface Props {
  status: StatusFilter;
  facets: Facets;
  moods: { mood: Mood; count: number }[];
  genres: Choice[];
  tags: Choice[];
  scores: { filter: ScoreFilter; count: number }[];
  results: number;
  onStatus: (status: StatusFilter) => void;
  onFacets: (facets: Facets) => void;
}

const TOP_TAGS = 10;
const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function FilterMenu({ status, facets, moods, genres, tags, scores, results, onStatus, onFacets }: Props) {
  const text = t.app.bar;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const active = filterCount(status, facets);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".cmenu-layer")) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  useEffect(() => {
    if (open && (document.documentElement.dataset.input === "keys" || button.current?.matches(":focus-visible"))) panel.current?.querySelector<HTMLElement>("button")?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    const direction = ARROWS[e.key];
    if (!direction || e.target instanceof HTMLSelectElement) return;
    e.preventDefault();
    const items = [...(panel.current?.querySelectorAll<HTMLElement>("button, select") ?? [])];
    spatialNext(items, e.target as HTMLElement, direction)?.focus();
  };

  const row = (label: string, children: ReactNode) => (
    <div className="smart__row" role="group" aria-label={label}>
      <span className="smart__label" aria-hidden="true">{label}</span>
      <div className="smart__choices">{children}</div>
    </div>
  );
  const chip = (key: string, label: string, count: number | null, pressed: boolean, onClick: () => void) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} onClick={onClick}>
      {label}{count !== null && <em>{formatNumber(count)}</em>}
    </button>
  );
  const chosenFirst = (list: Choice[], chosen: string | null) =>
    chosen && !list.some((c) => c.name === chosen) ? [{ name: chosen, count: 0 }, ...list] : list;
  const topTags = tags.slice(0, TOP_TAGS);
  const shownTags = chosenFirst(topTags, facets.tag).map((c) => tags.find((x) => x.name === c.name) ?? c);

  return (
    <div
      className="fmenu"
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget) && !e.relatedTarget.closest(".cmenu-layer")) setOpen(false);
      }}
    >
      <button ref={button} type="button" className={`pick fmenu__open${active > 0 ? " is-on" : ""}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        <SlidersIcon />
        <span>{text.allFilters}</span>
        {active > 0 && <em>{formatNumber(active)}</em>}
      </button>
      {open && (
        <div className="fmenu__panel" role="dialog" aria-label={text.allFilters} ref={panel} onKeyDown={onKeyDown}>
          <div className="fmenu__rows">
            {row(text.status, STATUS_FILTERS.map((s) => s !== "any" && chip(s, STATUS_FILTER_LABEL[s], null, status === s, () => onStatus(status === s ? "any" : s))))}
            {moods.length > 0 &&
              row(text.mood, moods.map(({ mood, count }) => chip(mood, MOOD_LABEL[mood], count, facets.mood === mood, () => onFacets({ ...facets, mood: facets.mood === mood ? null : mood }))))}
            {(genres.length > 0 || facets.genre) &&
              row(text.genre, chosenFirst(genres, facets.genre).map(({ name, count }) => chip(name, genreLabel(name), count, facets.genre === name, () => onFacets({ ...facets, genre: facets.genre === name ? null : name }))))}
            {scores.length > 0 &&
              row(t.review.filter.any, scores.map(({ filter, count }) => chip(filter, scoreFilterLabel(filter), count, facets.score === filter, () => onFacets({ ...facets, score: facets.score === filter ? null : filter }))))}
            {shownTags.length > 0 &&
              row(
                text.tag,
                <>
                  {shownTags.map(({ name, count }) => chip(name, name, count, facets.tag === name, () => onFacets({ ...facets, tag: facets.tag === name ? null : name })))}
                  {tags.length > topTags.length && (
                    <select className="pick smart__tags" aria-label={text.tagLabel} value="" onChange={(e) => e.target.value && onFacets({ ...facets, tag: e.target.value })}>
                      <option value="">{text.otherTag}</option>
                      {tags.slice(TOP_TAGS).map(({ name, count }) => (
                        <option key={name} value={name}>{text.choice(name, count)}</option>
                      ))}
                    </select>
                  )}
                </>,
              )}
          </div>
          <div className="fmenu__foot">
            <span>{gamesCount(results)}</span>
            <button
              type="button"
              className="btn-ghost"
              disabled={active === 0}
              onClick={() => {
                onStatus("any");
                onFacets(NO_FACETS);
              }}
            >
              {t.app.noResults.clearFacets}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
