import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { gameMap, mapSave, openMapHelp, setMapFound, type Game, type GameMap as MapData, type MapHelp, type MapPoint, type MapSave } from "../lib/api";
import { formatPlaytime, relativeTime } from "../lib/format";
import { askedBy, bringIn, closeUp, countCategories, countPlans, crowded, fit, freshSave, kindOf, isShown, keepInside, keptSlot, NO_SAVE, placeOf, saveSupport, startCategories, startPlan, withFound, ZOOM_STEP, zoomAt, type PlanCount, type SaveSupport, type View } from "../lib/gameMap";
import { reducedMotion } from "../lib/accessibility";
import { t } from "../lib/i18n";
import { remember, rememberedText } from "../lib/library";
import { THIN_LINES } from "../maps";
import { CheckIcon, ExternalIcon } from "./Icons";
import { MapIcon } from "./MapIcons";

export interface GameMapState {
  map: MapData;
  /** Cochés à la main ou trouvés dans la sauvegarde. */
  found: ReadonlySet<string>;
  /** Trouvés dans la sauvegarde : ils ne se décochent pas à la main. */
  saved: ReadonlySet<string>;
  save: SaveState | null;
  support: SaveSupport;
  error: string | null;
  tick: (points: string[], value: boolean) => Promise<boolean>;
  /** Ouvre dans le navigateur une recherche de photos ou de vidéos de l'endroit. */
  look: (point: string, target: MapHelp) => void;
}

interface SaveState {
  save: MapSave;
  used: boolean;
  choose: (slot: string) => void;
}

const SAVE = (appid: number) => `mapSave.${appid}`;
const SAVE_EVERY = 10_000;
const NOTHING: ReadonlySet<string> = new Set();

/** La sauvegarde du jeu, relue pendant que la carte est à l'écran : elle se coche au fil de la partie. */
function useMapSave(id: string, appid: number | null): { state: SaveState | null; save: MapSave | null | undefined } {
  const [read, setRead] = useState<{ id: string; save: MapSave | null } | null>(null);
  const [kept, setKept] = useState("");
  useEffect(() => {
    if (appid === null) return;
    const choice = rememberedText(SAVE(appid)) ?? "";
    setKept(choice);
    let [alive, busy] = [true, false];
    const update = () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      mapSave(id, choice === "" || choice === NO_SAVE ? null : choice)
        // Lecture impossible : les coches déjà là restent.
        .then((save) => alive && setRead((r) => (r?.id === id ? { id, save: freshSave(r.save, save) } : { id, save })))
        .catch(() => undefined)
        .finally(() => (busy = false));
    };
    update();
    if (choice === NO_SAVE) return () => void (alive = false);
    const timer = setInterval(update, SAVE_EVERY);
    window.addEventListener("focus", update);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [id, appid, kept]);
  const save = read?.id === id ? read.save : undefined;
  const state = useMemo(() => {
    if (!save || appid === null) return null;
    const choose = (slot: string) => {
      const next = slot === NO_SAVE ? NO_SAVE : keptSlot(save, slot);
      remember(SAVE(appid), next);
      setKept(next);
    };
    return { save, used: kept !== NO_SAVE, choose };
  }, [save, appid, kept]);
  return { state, save };
}

/** `undefined` pendant la lecture, `null` pour un jeu sans carte. */
export function useGameMap(id: string): GameMapState | null | undefined {
  const [load, setLoad] = useState<{ id: string; map: MapData | null } | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(NOTHING);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(id);
  live.current = id;
  useEffect(() => {
    let alive = true;
    setError(null);
    gameMap(id)
      .then((map) => {
        if (!alive) return;
        setTicked(new Set(map?.found));
        setLoad({ id, map });
      })
      .catch(() => alive && setLoad({ id, map: null }));
    return () => {
      alive = false;
    };
  }, [id]);
  const tick = useCallback(
    (points: string[], value: boolean) =>
      setMapFound(id, points, value)
        .then(() => {
          if (live.current !== id) return false;
          setError(null);
          setTicked((f) => withFound(f, points, value));
          return true;
        })
        .catch((e: unknown) => {
          if (live.current === id) setError(String(e));
          return false;
        }),
    [id],
  );
  const look = useCallback(
    (point: string, target: MapHelp) =>
      void openMapHelp(id, point, target)
        .then(() => live.current === id && setError(null))
        .catch((e: unknown) => live.current === id && setError(String(e))),
    [id],
  );
  const map = load?.id === id ? load.map : undefined;
  const shown = map ?? null;
  const { state: save, save: latest } = useMapSave(id, shown?.appid ?? null);
  const inSave = save?.used ? save.save : null;
  const saved = useMemo(() => (inSave ? new Set(inSave.found) : NOTHING), [inSave]);
  const found = useMemo(() => (saved.size > 0 ? withFound(ticked, [...saved], true) : ticked), [ticked, saved]);
  if (map === undefined) return undefined;
  return shown && { map: shown, found, saved, save, support: saveSupport(shown, latest), error, tick, look };
}

const SEEN = (appid: number) => `mapSeen.${appid}`;

/** La carte reste cachée tant que le joueur n'a pas accepté de tout voir ; son choix vaut pour ce jeu. */
function Veiled({ appid, className, children }: { appid: number; className: string; children: ReactNode }) {
  const [seen, setSeen] = useState(() => rememberedText(SEEN(appid)) === "1");
  const text = t.fiche.map;
  if (seen) return children;
  return (
    <div className={`gmap-veil ${className}`}>
      <h3>{text.veilTitle}</h3>
      <p>{text.veilText}</p>
      <button
        type="button"
        className="btn-ghost gmap-veil__show"
        data-nav
        onClick={() => {
          remember(SEEN(appid), "1");
          setSeen(true);
        }}
      >
        {text.veilShow}
      </button>
    </div>
  );
}

const DRAG_FROM = 5;
const KEY_MENU_ECHO = 1000;
const CARD_GAP = 28;
const ZOOM_BAR = 56;
/** Vue rapprochée dans la fiche d'un point : sa taille, celle de `.gmap__near`. */
const NEAR = { w: 240, h: 136 };
const CARD_EDGE = 8;
/** Sous cette largeur, la fiche d'un point se pose en bas de la carte. */
const NARROW = 560;

interface CanvasProps {
  state: GameMapState;
  title: string;
  /** Carte montrée, parmi celles du jeu ; `points` ne contient que les siens. */
  plan: string;
  points: MapPoint[];
  /** Petite carte dans une liste : la molette continue de faire défiler la page tant qu'on n'a pas cliqué dedans. */
  mini?: boolean;
  children?: ReactNode;
}

function MapCanvas({ state: { map, found, saved, tick, look }, title, plan, points, mini = false, children }: CanvasProps) {
  const text = t.fiche.map;
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const marks = useRef<{ el: HTMLElement; point: MapPoint }[]>([]);
  const [icons, setIcons] = useState(false);
  const view = useRef<View | null>(null);
  const box = useRef({ w: 0, h: 0 });
  const drawn = useRef<object | null>(null);
  const glide = useRef<Animation | null>(null);
  const moved = useRef(false);
  const drag = useRef<{ x: number; y: number; from: View; on: boolean } | null>(null);
  const pressing = useRef(false);
  const refocus = useRef<string | null>(null);
  const keyMarkAt = useRef(0);
  const [picked, setPicked] = useState<{ id: string; keys: boolean } | null>(null);
  const [picture, setPicture] = useState<{ of: string; state: "ready" | "failed" } | null>(null);
  const [tries, setTries] = useState(0);
  const shownPlan = map.plans.find((p) => p.key === plan) ?? map.plans[0];
  /** Téléchargée par Ludex à la première ouverture : en attente tant qu'elle n'a pas répondu. */
  const image = tries ? `${shownPlan.image}&try=${tries}` : shownPlan.image;
  const pictureState = picture && picture.of === image ? picture.state : null;
  const world = useMemo(() => ({ w: shownPlan.width, h: shownPlan.height }), [shownPlan]);
  const zones = useMemo(() => new Map(map.zones.map((z) => [z.key, z.name])), [map]);
  const byId = useMemo(() => new Map(points.map((p) => [p.id, p])), [points]);
  const chosen = picked ? (byId.get(picked.id) ?? null) : null;
  const shown = useRef({ byId, chosen });
  shown.current = { byId, chosen };
  const framed = mini ? points : map.points.filter((p) => p.plan === plan);

  /** Déplacer la carte ne bouge que le calque : ni React ni les points ne sont relus. Un zoom change leurs variables. */
  const apply = (next: View, smooth = false) => {
    const el = host.current;
    if (!el) return;
    const sheet = layer.current!;
    const before = view.current;
    const from = smooth && before && !reducedMotion() ? getComputedStyle(sheet) : null;
    const start = from && { translate: from.translate, scale: String((parseFloat(from.scale) || 1) * (before!.s / next.s)) };
    const zoomed = before?.s !== next.s || drawn.current !== world;
    drawn.current = world;
    view.current = next;
    el.classList.toggle("is-far", next.s < 0.3);
    sheet.style.translate = `${next.x}px ${next.y}px`;
    if (zoomed) {
      sheet.style.setProperty("--ms", String(next.s));
      sheet.style.setProperty("--mw", `${world.w * next.s}px`);
      sheet.style.setProperty("--mh", `${world.h * next.s}px`);
    }
    glide.current?.cancel();
    glide.current = start && sheet.animate([start, { translate: sheet.style.translate, scale: "1" }], { duration: parseFloat(from!.getPropertyValue("--lx-dur-4")), easing: from!.getPropertyValue("--lx-ease").trim() });
    // Un point hors de la carte ne doit être atteint ni par les flèches, ni par la manette.
    let inside = 0;
    for (const mark of marks.current) {
      const on = isShown(mark.point, next, box.current, world);
      mark.el.toggleAttribute("data-off", !on);
      if (on) inside += 1;
    }
    const dense = crowded(inside, mini ? 24 : 30, next, box.current, world);
    el.classList.toggle("is-crowded", dense);
    if (!dense) setIcons(true);
    const at = shown.current.chosen && placeOf(shown.current.chosen, next, world);
    const c = card.current;
    if (!at || !c || box.current.w < NARROW) return;
    const right = at.x + CARD_GAP + c.offsetWidth + CARD_EDGE <= box.current.w;
    const left = right ? at.x + CARD_GAP : Math.max(CARD_EDGE, at.x - CARD_GAP - c.offsetWidth);
    c.style.left = `${Math.min(left, box.current.w - c.offsetWidth - CARD_EDGE)}px`;
    c.style.top = `${Math.max(CARD_EDGE, Math.min(at.y - CARD_GAP, box.current.h - c.offsetHeight - CARD_EDGE))}px`;
  };

  const frame = (smooth = false) => {
    moved.current = false;
    // Les boutons de zoom ne recouvrent aucun point de la vue de départ.
    apply(fit({ w: box.current.w, h: Math.max(1, box.current.h - ZOOM_BAR) }, world, framed), smooth);
  };
  const zoom = (factor: number, at?: { x: number; y: number }, smooth = false) => {
    if (!view.current) return;
    moved.current = true;
    const center = chosen ? placeOf(chosen, view.current, world) : { x: box.current.w / 2, y: box.current.h / 2 };
    apply(zoomAt(view.current, factor, at ?? center, box.current, world), smooth);
  };

  useLayoutEffect(() => {
    marks.current = [...layer.current!.querySelectorAll<HTMLElement>(".gmap__pt")].map((el) => ({ el, point: byId.get(el.dataset.point!)! }));
  }, [byId]);

  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w === 0 || h === 0) return;
      box.current = { w, h };
      el.classList.toggle("is-narrow", w < NARROW);
      if (!view.current || !moved.current) frame();
      else apply(keepInside(view.current, box.current, world));
    };
    // Autre carte du jeu : cadrée de nouveau, sans garder la fiche ouverte sur la précédente.
    moved.current = false;
    setPicked(null);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [shownPlan]);

  // Après chaque rendu : points ajoutés ou retirés par un filtre, fiche ouverte, focus à rendre.
  useLayoutEffect(() => {
    if (view.current) apply(view.current);
    if (refocus.current) {
      const el = host.current!;
      const back = el.querySelector<HTMLElement>(`[data-point="${refocus.current}"]`) ?? el.querySelector<HTMLElement>(".gmap__pt:not([data-off])") ?? el.querySelector<HTMLElement>(".gmap__zoom button");
      refocus.current = null;
      back?.focus({ preventScroll: true });
    }
  }, [points, found, picked]);

  useEffect(() => {
    if (picked?.keys) card.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [picked]);

  // React pose la molette en écoute passive : impossible d'y retenir le défilement de la page.
  const wheel = useRef<(e: WheelEvent) => void>(() => undefined);
  wheel.current = (e) => {
    if (mini && !e.ctrlKey && !host.current?.contains(document.activeElement)) return;
    e.preventDefault();
    const r = host.current!.getBoundingClientRect();
    const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : 1;
    zoom(Math.exp(-e.deltaY * lines * 0.0016), { x: e.clientX - r.left, y: e.clientY - r.top });
  };
  useEffect(() => {
    const el = host.current!;
    const on = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  const onDown = (e: PointerEvent) => {
    pressing.current = true;
    if (e.button !== 0 || !view.current || (e.target as Element).closest(".gmap__card, .gmap__zoom, .gmap__plan")) return;
    drag.current = { x: e.clientX, y: e.clientY, from: view.current, on: false };
  };
  const onMove = (e: PointerEvent) => {
    if (pressing.current && e.buttons === 0) return onUp();
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.on) {
      if (Math.hypot(dx, dy) < DRAG_FROM) return;
      d.on = true;
      moved.current = true;
      host.current!.setPointerCapture(e.pointerId);
      host.current!.classList.add("is-dragged");
    }
    apply(keepInside({ s: d.from.s, x: d.from.x + dx, y: d.from.y + dy }, box.current, world));
  };
  const onUp = () => {
    pressing.current = false;
    host.current?.classList.remove("is-dragged");
    // Le clic qui suit un déplacement ne choisit rien : il est encore à venir.
    const d = drag.current;
    if (d?.on) setTimeout(() => drag.current === d && (drag.current = null));
    else drag.current = null;
  };

  const mark = (p: MapPoint) => {
    const keys = picked?.keys === true;
    void tick([p.id], !found.has(p.id)).then(() => {
      if (keys) refocus.current = p.id;
      setPicked(null);
    });
  };
  /** Clic droit, ou touche Menu : coché sans ouvrir la fiche du point. */
  const quickMark = (p: MapPoint, keys: boolean) => {
    if (saved.has(p.id)) return setPicked({ id: p.id, keys });
    if (keys) refocus.current = p.id;
    void tick([p.id], !found.has(p.id)).then((done) => {
      if (!done && keys) refocus.current = null;
      if (picked?.id === p.id) setPicked(null);
    });
  };
  const close = () => {
    if (picked?.keys) refocus.current = picked.id;
    setPicked(null);
  };
  const near = chosen && !mini ? closeUp(chosen, NEAR, world) : null;
  const first = chosen?.id ?? points[0]?.id;

  return (
    <div
      ref={host}
      className={`gmap ${mini ? "gmap--mini" : ""} ${THIN_LINES.has(map.appid) ? "gmap--thin" : ""}`}
      // Un attribut, pas une classe : `className` qui change effacerait celles que pose `apply`.
      data-waiting={pictureState === "ready" ? undefined : ""}
      role="group"
      aria-label={text.label(title)}
      tabIndex={-1}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClickCapture={(e) => {
        if (drag.current?.on) e.stopPropagation();
      }}
      onClick={(e) => {
        if (picked && !(e.target as Element).closest(".gmap__pt, .gmap__card, .gmap__zoom, .gmap__plan")) setPicked(null);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !picked) return;
        e.stopPropagation();
        close();
      }}
    >
      <div ref={layer} className="gmap__layer">
        <img
          className="gmap__img"
          key={image}
          src={image}
          width={world.w}
          height={world.h}
          alt=""
          draggable={false}
          onLoad={() => setPicture({ of: image, state: "ready" })}
          onError={() => setPicture({ of: image, state: "failed" })}
        />
        {map.zones.map((z) => z.plan === plan && z.at && <span key={z.key} className="gmap__zone" aria-hidden style={{ "--px": z.at[0], "--py": z.at[1] } as CSSProperties}>{z.name}</span>)}
        {points.map((p) => {
          const done = found.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className={`gmap__pt ${done ? "is-found" : ""} ${chosen?.id === p.id ? "is-picked" : ""}`}
              data-nav
              data-point={p.id}
              tabIndex={p.id === first ? 0 : -1}
              aria-expanded={chosen?.id === p.id}
              aria-label={text.point(p.name, zones.get(p.zone) ?? "", done)}
              title={saved.has(p.id) ? `${p.name}\n${text.saved}` : text.hint(p.name, done)}
              style={{ "--px": p.x, "--py": p.y } as CSSProperties}
              onFocus={() => {
                if (pressing.current || !view.current) return;
                const next = bringIn(view.current, p, box.current, world);
                if (next === view.current) return;
                moved.current = true;
                apply(next, true);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (Date.now() - keyMarkAt.current < KEY_MENU_ECHO) return;
                quickMark(p, false);
              }}
              onKeyDown={(e) => {
                if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
                e.preventDefault();
                e.stopPropagation();
                keyMarkAt.current = Date.now();
                if (!e.repeat) quickMark(p, true);
              }}
              onClick={(e) => setPicked(chosen?.id === p.id ? null : { id: p.id, keys: e.detail === 0 })}
            >
              {icons && <MapIcon kind={done ? "found" : p.category} />}
            </button>
          );
        })}
      </div>
      {pictureState !== "ready" && (
        <div className="gmap__wait" role="status">
          <p>{pictureState ? text.failed : text.loading}</p>
          {pictureState && <button type="button" className="btn-ghost" data-nav onClick={() => setTries((n) => n + 1)}>{text.retry}</button>}
        </div>
      )}
      {chosen && (
        <div ref={card} className="gmap__card" role="group" aria-label={chosen.name}>
          {near && (
            <div className="gmap__near" aria-hidden>
              <img src={image} alt="" draggable={false} style={{ width: near.w, height: near.h, left: near.x, top: near.y }} />
              <i style={{ left: near.at.x, top: near.at.y }} />
            </div>
          )}
          <strong>{chosen.name}</strong>
          <p>{[kindOf(map, chosen), zones.get(chosen.zone)].filter(Boolean).join(", ")}</p>
          {chosen.hint && <p className="gmap__hint">{chosen.hint}</p>}
          {saved.has(chosen.id) ? (
            <p className="gmap__saved"><CheckIcon />{text.saved}</p>
          ) : (
            <button type="button" className={found.has(chosen.id) ? "btn-ghost" : "btn-play gmap__tick"} data-nav onClick={() => mark(chosen)}>
              {found.has(chosen.id) ? text.untick : text.tick}
            </button>
          )}
          <div className="gmap__look">
            {(["photos", "video"] as const).map((target) => (
              <button key={target} type="button" className="btn-ghost" data-nav title={text.lookNote} onClick={() => look(chosen.id, target)}>
                {text[target]}
                <ExternalIcon />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="gmap__zoom">
        <button type="button" className="btn-icon" data-nav aria-label={text.zoomIn} title={text.zoomIn} onClick={() => zoom(ZOOM_STEP, undefined, true)}>+</button>
        <button type="button" className="btn-icon" data-nav aria-label={text.zoomOut} title={text.zoomOut} onClick={() => zoom(1 / ZOOM_STEP, undefined, true)}>−</button>
        <button type="button" className="btn-ghost" data-nav onClick={() => frame(true)}>{text.fit}</button>
      </div>
      {children}
    </div>
  );
}

/** Choix de la carte d'un jeu qui en a plusieurs, avec ce qu'il y reste à trouver. */
function PlanPick({ plans, value, onChange }: { plans: PlanCount[]; value: string; onChange: (plan: string) => void }) {
  const text = t.fiche.map;
  if (plans.length < 2) return null;
  return (
    <select className="pick gmap__plan" data-nav-pad aria-label={text.plan} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()}>
      {plans.map((p) => <option key={p.key} value={p.key}>{p.total > 0 ? text.planLeft(p.name, p.left) : p.name}</option>)}
    </select>
  );
}

/** La partie suivie ne s'ouvre pas : rien n'a pu être coché avec elle. */
const isBroken = (save: MapSave) => save.slots.some((s) => s.key === save.slot && !s.readable);

/** La partie dont la sauvegarde coche la carte. */
function SavePick({ state: { save, used, choose }, limit }: { state: SaveState; limit: string | null }) {
  const text = t.fiche.map;
  const broken = used && isBroken(save);
  return (
    <div className="gmap-side__save">
      <select className="pick" data-nav-pad aria-label={text.saveLabel} value={used ? save.slot : NO_SAVE} onChange={(e) => choose(e.target.value)} onKeyDown={(e) => e.stopPropagation()}>
        {save.slots.map((s) => (
          <option key={s.key} value={s.key}>
            {[
              s.name ?? text.saveSlot(s.number ?? 1),
              s.percent !== null && text.savePercent(s.percent),
              s.minutes !== null && formatPlaytime(s.minutes),
              relativeTime(Math.floor(s.modified / 1000)).toLowerCase(),
            ].filter(Boolean).join(", ")}
          </option>
        ))}
        <option value={NO_SAVE}>{text.saveOff}</option>
      </select>
      {broken ? <p role="status">{text.saveBroken}</p> : used && limit && <p>{limit}</p>}
    </div>
  );
}

const PLAN = (appid: number) => `mapPlan.${appid}`;
const SHOWN = (appid: number) => `mapShown.${appid}`;

/** Onglet « Carte » : tous les objets du jeu, avec une liste pour choisir lesquels voir. */
export function MapTab({ game, state, only }: { game: Game; state: GameMapState; only: readonly string[] | null }) {
  const { map, found, error, support } = state;
  const text = t.fiche.map;
  const followed = state.save?.used === true && !isBroken(state.save.save);
  const [on, setOn] = useState<ReadonlySet<string>>(() => (only ? new Set(only) : startCategories(map, rememberedText(SHOWN(map.appid)))));
  const [hideFound, setHideFound] = useState(false);
  const counts = useMemo(() => countCategories(map, found), [map, found]);
  const wanted = useMemo(() => map.points.filter((p) => on.has(p.category)), [map, on]);
  const plans = useMemo(() => countPlans(map, wanted, found), [map, wanted, found]);
  const [plan, setPlan] = useState(() => startPlan(plans, only ? null : rememberedText(PLAN(map.appid))));
  const points = useMemo(() => wanted.filter((p) => p.plan === plan && !(hideFound && found.has(p.id))), [wanted, plan, hideFound, found]);
  const choose = (next: ReadonlySet<string>) => {
    setOn(next);
    remember(SHOWN(map.appid), JSON.stringify([...next]));
  };
  const all = on.size === map.categories.length;
  return (
    <Veiled appid={map.appid} className="gmap-veil--tab">
      <div className="gmap-tab">
        <section className="gmap-side" aria-label={text.filters}>
          <h3>{text.found(found.size, map.points.length)}</h3>
          <p>{followed ? text.saveNote : text.foundNote}</p>
          {state.save && <SavePick state={state.save} limit={map.saveLimit} />}
          {support === "missing" && <div className="gmap-side__save"><p>{[text.saveMissing, map.saveLimit].filter(Boolean).join(". ")}</p></div>}
          {support === "hand" && <div className="gmap-side__save"><p>{text.saveUnread}</p></div>}
          <ul>
            {counts.map((c) => (
              <li key={c.key}>
                <button type="button" className="gmap-side__kind" data-nav aria-pressed={on.has(c.key)} onClick={() => choose(withFound(on, [c.key], !on.has(c.key)))}>
                  <i><MapIcon kind={c.key} /></i>
                  <span>
                    {c.name}
                    {c.goal && <em>{c.goal}</em>}
                    {followed && c.byHand && <em>{text.byHand}</em>}
                  </span>
                  <small>{c.found}/{c.total}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className="gmap-side__foot">
            <button type="button" className="ach__act" data-nav onClick={() => choose(new Set(all ? [] : map.categories.map((c) => c.key)))}>
              {all ? text.hideAll : text.showAll}
            </button>
            <button type="button" role="checkbox" className="gmap-side__hide" data-nav aria-checked={hideFound} onClick={() => setHideFound((h) => !h)}>
              <span className="gmap-side__box">{hideFound && <CheckIcon />}</span>
              {text.hideFound}
            </button>
          </div>
        </section>
        <MapCanvas state={state} title={game.title} plan={plan} points={points}>
          <PlanPick
            plans={plans}
            value={plan}
            onChange={(next) => {
              setPlan(next);
              remember(PLAN(map.appid), next);
            }}
          />
          {on.size === 0 && <p className="gmap__empty">{text.nothing}</p>}
        </MapCanvas>
      </div>
      {error && <p className="achs__note achs__note--warn" role="status">{error}</p>}
      <p className="achs__note">{[map.note, text.credit(map.credit)].filter(Boolean).join(". ")}</p>
    </Veiled>
  );
}

/** La même carte, sous un succès : seulement les objets qu'il demande. */
export function AchievementMap({ game, state, achievement, onOpen }: { game: Game; state: GameMapState; achievement: string; onOpen: () => void }) {
  const { map, found, error, tick } = state;
  const text = t.fiche.map;
  const [undo, setUndo] = useState<string[] | null>(null);
  const points = useMemo(() => askedBy(map, achievement), [map, achievement]);
  const left = points.filter((p) => !found.has(p.id)).map((p) => p.id);
  const plans = useMemo(() => countPlans(map, points, found).filter((p) => p.total > 0), [map, points, found]);
  const [plan, setPlan] = useState(() => startPlan(plans));
  const here = useMemo(() => points.filter((p) => p.plan === plan), [points, plan]);
  return (
    <Veiled appid={map.appid} className="gmap-veil--mini">
      <MapCanvas state={state} title={game.title} plan={plan} points={here} mini>
        <PlanPick plans={plans} value={plan} onChange={setPlan} />
      </MapCanvas>
      <div className="ach__mapfoot">
        <p className="achs__note" aria-live="polite">{text.under(points.length - left.length, points.length)}</p>
        <span className="ach__acts">
          {left.length > 0 ? (
            <button type="button" className="ach__act" data-nav onClick={() => void tick(left, true).then(() => setUndo(left))}>{text.tickAll}</button>
          ) : (
            undo && <button type="button" className="ach__act" data-nav onClick={() => void tick(undo, false).then(() => setUndo(null))}>{text.undo}</button>
          )}
          <button type="button" className="ach__act" data-nav onClick={onOpen}>{text.open}</button>
        </span>
      </div>
      {error && <p className="achs__note achs__note--warn" role="status">{error}</p>}
    </Veiled>
  );
}
