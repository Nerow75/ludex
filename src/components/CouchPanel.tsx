import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { CouchAction } from "../lib/couch";
import { COUCH_BATCH, resultLimit } from "../lib/couchSearch";
import { lastPadFamily, padName, type PadKey } from "../lib/gamepad";
import { t } from "../lib/i18n";
import { spatialNext } from "../lib/spatial";
import { reveal } from "./couchFocus";
import { CheckIcon, ChevronRightIcon } from "./Icons";

export interface CouchPanelControl {
  act: (a: CouchAction) => void;
  key: (e: KeyboardEvent) => boolean;
}

type PanelLayout = "list" | "letters" | "shots" | "phrases";

export interface PanelItem {
  id: string;
  label: string;
  detail?: string | null;
  value?: string | null;
  art?: ReactNode;
  pressed?: boolean;
  more?: boolean;
  disabled?: boolean;
  dim?: boolean;
  action?: string;
  onPress?: () => void;
  then?: string;
  extra?: { label: string; run: () => void };
}

export interface PanelSection {
  id: string;
  title?: string;
  note?: string | null;
  layout?: PanelLayout;
  items: PanelItem[];
}

export interface PanelTabs {
  label: string;
  list: { id: string; label: string }[];
  current: string;
  onStep: (delta: 1 | -1) => void;
  onChoose: (id: string) => void;
}

export interface PanelHint {
  pad: PadKey[];
  keys: string[];
  label: string;
}

interface Props {
  title: string;
  subtitle?: string | null;
  field?: string | null;
  placeholder?: string;
  longField?: boolean;
  sections: PanelSection[];
  tabs?: PanelTabs;
  message?: { text: string; error?: boolean } | null;
  pad: boolean;
  first?: string | null;
  hints?: PanelHint[];
  onFocusItem?: (id: string) => void;
  onAct?: (a: CouchAction) => boolean;
  onKey?: (e: KeyboardEvent) => boolean;
  onBack: () => void;
  control: RefObject<CouchPanelControl | null>;
}

const ROUND: ReadonlySet<PadKey> = new Set(["A", "B", "X", "Y"]);

export const hint = (pad: PadKey[], keys: string[], label: string): PanelHint => ({ pad, keys, label });

const padLabel = (key: PadKey): string => {
  const family = lastPadFamily();
  const name = padName(key, family);
  if (name !== null) return name;
  if (key === "view") return family === "playstation" ? t.extras.couch.createKey : t.app.key.view;
  return key === "menu" ? t.app.key.menu : key;
};

export function CouchHints({ pad, hints, hidden = false }: { pad: boolean; hints: PanelHint[]; hidden?: boolean }) {
  return (
    <footer className={`couch__keys ${hidden ? "is-hidden" : ""}`} aria-hidden>
      {hints.map((h) => <CouchHint key={h.label} pad={pad} hint={h} />)}
    </footer>
  );
}

export function CouchHint({ pad, hint: h }: { pad: boolean; hint: PanelHint }) {
  return (
    <span>
      {pad
        ? h.pad.map((k) => <kbd key={k} className={ROUND.has(k) ? "pad" : undefined}>{padLabel(k)}</kbd>)
        : h.keys.map((k) => <kbd key={k}>{k}</kbd>)}{" "}
      {h.label}
    </span>
  );
}

export function CouchPanel({ title, subtitle, field, placeholder, longField = false, sections, tabs, message, pad, first = null, hints = [], onFocusItem, onAct, onKey, onBack, control }: Props) {
  const [focus, setFocus] = useState<string | null>(first);
  const [limit, setLimit] = useState(COUCH_BATCH);
  const lastIndex = useRef(0);
  const root = useRef<HTMLElement>(null);

  const all = sections.flatMap((s) => s.items);
  const usable = all.filter((i) => !i.disabled);
  const current = usable.find((i) => i.id === focus) ?? usable[Math.min(lastIndex.current, usable.length - 1)] ?? null;
  const index = current ? usable.indexOf(current) : 0;
  const shown = resultLimit(limit, current ? all.indexOf(current) : 0, all.length);
  if (current) lastIndex.current = index;
  const signature = usable.map((i) => i.id).join("|");

  useEffect(() => {
    if (!current) return root.current?.focus({ preventScroll: true });
    onFocusItem?.(current.id);
    const el = root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(current.id)}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (index === 0) el.closest("[data-scroll]")?.scrollTo(0, 0);
    reveal(el);
  }, [current?.id, signature]);

  useEffect(() => {
    setLimit(COUCH_BATCH);
    lastIndex.current = 0;
  }, [tabs?.current]);

  const press = (item: PanelItem | null) => {
    if (!item || item.disabled) return;
    setFocus(item.then ?? item.id);
    item.onPress?.();
  };

  const move = (dir: "up" | "down" | "left" | "right", steps = 1) => {
    const items = [...(root.current?.querySelectorAll<HTMLElement>("[data-key]:not(:disabled)") ?? [])];
    let at = items.find((el) => el.dataset.key === current?.id);
    for (let i = 0; at && i < steps; i++) at = spatialNext(items, at, dir) ?? (i === 0 ? undefined : at);
    if (at?.dataset.key) setFocus(at.dataset.key);
  };

  const act = (a: CouchAction) => {
    if (onAct?.(a)) return;
    switch (a) {
      case "up":
      case "down":
      case "left":
      case "right":
        return move(a);
      case "prevRow":
      case "nextRow":
        return move(a === "nextRow" ? "down" : "up", 6);
      case "first":
      case "last":
        return setFocus((a === "first" ? usable[0] : usable[usable.length - 1])?.id ?? null);
      case "prevFilter":
      case "nextFilter":
        return tabs?.onStep(a === "nextFilter" ? 1 : -1);
      case "confirm":
        return press(current);
      case "fiche":
        return current?.extra?.run();
      case "back":
        return onBack();
      default:
        return;
    }
  };
  const latest = useRef({ act, onKey });
  latest.current = { act, onKey };
  useEffect(() => {
    control.current = { act: (a) => latest.current.act(a), key: (e) => latest.current.onKey?.(e) ?? false };
    return () => {
      control.current = null;
    };
  }, [control]);

  const text = t.extras.couch;
  const keys = t.extras.keys;
  const footer: PanelHint[] = [
    ...(current?.onPress ? [hint(["A"], [keys.enter], current.action ?? text.hints.confirm)] : []),
    ...(current?.extra ? [hint(["X"], [keys.space], current.extra.label)] : []),
    ...hints,
    ...(tabs ? [hint(["LT", "RT"], ["Ctrl", "←", "→"], text.panels.filter)] : []),
    hint(["B"], [keys.esc], text.hints.back),
  ];
  let before = 0;
  return (
    <>
      <div className="couch__shade" onClick={onBack} aria-hidden />
      <section ref={root} className="couch__side" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="couch__side-head">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
          {field !== undefined && field !== null && <p className={`couch__field ${longField ? "couch__field--long" : ""} ${field ? "" : "is-empty"}`} aria-live="polite"><span>{field || placeholder}</span></p>}
          {tabs && (
            <div className="couch__tabs" role="group" aria-label={tabs.label}>
              {tabs.list.map((tab) => (
                <button key={tab.id} type="button" tabIndex={-1} aria-pressed={tab.id === tabs.current} onClick={() => tabs.onChoose(tab.id)}>{tab.label}</button>
              ))}
            </div>
          )}
        </header>
        <div
          className="couch__side-list"
          data-scroll
          onScroll={(e) => {
            const el = e.currentTarget;
            if (shown < all.length && el.scrollTop + el.clientHeight * 2 > el.scrollHeight) setLimit(shown + COUCH_BATCH);
          }}
        >
          {sections.map((s) => {
            const start = before;
            before += s.items.length;
            const items = s.items.slice(0, Math.max(0, shown - start));
            if (s.items.length && !items.length) return null;
            return (
              <div key={s.id} className={`couch__group couch__group--${s.layout ?? "list"}`} role="group" aria-label={s.title ?? title}>
                {s.title && <h3>{s.title}</h3>}
                {s.note && <p className="couch__side-note">{s.note}</p>}
                {items.map((item) => (
                  <PanelButton key={item.id} item={item} layout={s.layout ?? "list"} on={current?.id === item.id} onPress={() => press(item)} />
                ))}
              </div>
            );
          })}
        </div>
        {message && <p className={`couch__side-msg ${message.error ? "is-error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
        <footer className="couch__keys couch__keys--side" aria-hidden>
          {footer.filter((h) => (pad ? h.pad : h.keys).length > 0).map((h) => <CouchHint key={h.label} pad={pad} hint={h} />)}
        </footer>
      </section>
    </>
  );
}

function PanelButton({ item, layout, on, onPress }: { item: PanelItem; layout: PanelLayout; on: boolean; onPress: () => void }) {
  const kind = layout === "list" || layout === "phrases" ? "couch__key--item" : layout === "shots" ? "couch__key--shot" : [...item.label].length > 1 ? "couch__key--wide" : "";
  return (
    <button
      type="button"
      className={`couch__key ${kind} ${on ? "is-focus" : ""} ${item.dim ? "is-dim" : ""}`}
      data-key={item.id}
      tabIndex={on ? 0 : -1}
      aria-pressed={item.pressed}
      aria-label={layout === "shots" ? item.label : undefined}
      aria-description={item.extra && `${t.extras.keys.space} : ${item.extra.label}`}
      disabled={item.disabled}
      onClick={onPress}
    >
      {item.art}
      {layout === "letters" && item.label}
      {(layout === "list" || layout === "phrases") && (
        <>
          <span className="couch__item-text">
            <span>{item.label}</span>
            {item.detail && <small>{item.detail}</small>}
          </span>
          {item.value && <b>{item.value}</b>}
          {item.pressed && <CheckIcon />}
          {item.more && <ChevronRightIcon />}
        </>
      )}
    </button>
  );
}
