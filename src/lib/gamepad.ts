import { useEffect, useRef, useState } from "react";

/** Action de navigation produite par la manette. */
export type PadAction =
  | "up"
  | "down"
  | "left"
  | "right"
  | "confirm"
  | "back"
  | "details"
  | "favorite"
  | "prevSection"
  | "nextSection"
  | "prevFilter"
  | "nextFilter"
  | "nextSort"
  | "menu"
  | "couch";

export type PadFamily = "xbox" | "playstation" | "nintendo";

export type PadKey = "A" | "B" | "X" | "Y" | "LB" | "RB" | "LT" | "RT" | "view" | "menu";

const PAD_NAMES: Record<Exclude<PadFamily, "xbox">, Partial<Record<PadKey, string>>> = {
  playstation: { A: "✕", B: "○", X: "□", Y: "△", LB: "L1", RB: "R1", LT: "L2", RT: "R2", menu: "Options" },
  nintendo: { A: "B", B: "A", X: "Y", Y: "X", LB: "L", RB: "R", LT: "ZL", RT: "ZR", view: "−", menu: "+" },
};

export function padFamily(id: string): PadFamily {
  if (/054c|dualsense|dualshock|playstation/i.test(id)) return "playstation";
  if (/057e|nintendo|joy-con/i.test(id)) return "nintendo";
  return "xbox";
}

export const padName = (key: PadKey, family: PadFamily): string | null => (family === "xbox" ? (key === "view" || key === "menu" ? null : key) : PAD_NAMES[family][key] ?? null);

/** Vendor puis Product, tels que Chromium les écrit dans l'identifiant. */
const WHEEL_IDS: [vendor: string, products: string][] = [
  ["0eb7|346e|3416|3670|2433", "[0-9a-f]{4}"], // Fanatec, Moza, Cammus, Simagic, Asetek : aucun ne fait de manette
  ["046d", "c24f|c26[01267de]|c272|c29[4589abc]|ca0[34]"], // Logitech
  ["044f", "b605|b65[134a]|b66[9def]|b67f|b696"], // Thrustmaster
  ["0483", "0522|a355"], // Simagic, VRS
  ["16d0", "0d5[af]|0d6[01]"], // Simucube
  ["11ff", "3245|1212|1112|1211|2141"], // PXN
];
const WHEEL = new RegExp(
  ["wheel|volant|driving force|\\bpedals?\\b|shifter|hand ?brake|simucube|fanatec", ...WHEEL_IDS.map(([v, p]) => `vendor: (?:${v}) product: (?:${p})`)].join("|"),
  "i",
);

/**
 * Volant, pédalier, levier de vitesses : jamais lus. Une pédale au repos y vaut un stick tenu à
 * fond, un rapport engagé un bouton tenu. XInput annonce le sien « XInput STANDARD WHEEL ».
 */
export const isWheel = (id: string): boolean => WHEEL.test(id);

let lastPad: PadFamily = "xbox";
export const lastPadFamily = (): PadFamily => lastPad;

type Direction = "up" | "down" | "left" | "right";

/**
 * Boutons du « standard mapping » de la Gamepad API (manettes Xbox, PlayStation via XInput, etc.).
 * Du plus large au plus fin, comme les onglets d'une console : gâchettes hautes = section de la
 * barre latérale, gâchettes basses = filtre de la grille, bouton Vue = tri suivant, bouton Menu
 * (Start, Options) = menu contextuel du jeu choisi, comme la touche Menu du clavier. Les clics des
 * sticks (10, 11) restent libres : trop faciles à enfoncer sans le vouloir. Bouton Guide (16, Xbox,
 * PS) ou Vue + Menu ensemble = mode canapé.
 */
const BUTTONS: [number, PadAction][] = [
  [0, "confirm"], // A
  [1, "back"], // B
  [2, "details"], // X
  [3, "favorite"], // Y
  [4, "prevSection"], // LB
  [5, "nextSection"], // RB
  [6, "prevFilter"], // LT
  [7, "nextFilter"], // RT
  [8, "nextSort"], // Vue (Back, Select, Share)
  [9, "menu"], // Menu (Start, Options)
  [16, "couch"], // Guide (Xbox, PS) : souvent pris par Windows (Game Bar), d'où la combinaison
];
/**
 * Vue et Menu agissent au relâchement : enfoncés ensemble, ils donnent le mode canapé à la place
 * de leurs actions (combinaison qui ne dépend pas du bouton Guide, rarement lu par la Gamepad API).
 */
const CHORD = [8, 9] as const;
const DPAD: [number, Direction][] = [
  [12, "up"],
  [13, "down"],
  [14, "left"],
  [15, "right"],
];

/** Inclinaison du stick à partir de laquelle il compte comme une direction. */
const DEADZONE = 0.5;
/** Un stick déjà tenu reste tenu jusqu'ici : sans cet écart, un stick qui tremble autour du seuil donne un pas à chaque passage. */
const LET_GO = 0.35;
/** En diagonale, l'autre axe doit dépasser l'axe tenu d'autant pour prendre sa place. */
const TURN = 1.3;
/** Direction maintenue : premier pas immédiat, puis répétition après ce délai… */
const REPEAT_DELAY = 380;
/** … à ce rythme. */
const REPEAT_EVERY = 110;

/** État lu sur une manette à un instant donné. */
export interface PadSnapshot {
  pressed: boolean[];
  axes: number[];
}

export function snapshot(pad: Gamepad): PadSnapshot {
  return { pressed: pad.buttons.map((b) => b.pressed), axes: [...pad.axes] };
}

const crossOf = (s: PadSnapshot): Direction | null => DPAD.find(([i]) => s.pressed[i])?.[1] ?? null;

/** Direction demandée : la croix d'abord, sinon l'axe dominant du stick gauche. `held` = celle que le stick tient déjà. */
function direction(s: PadSnapshot, held: Direction | null): Direction | null {
  const cross = crossOf(s);
  if (cross) return cross;
  const [x = 0, y = 0] = s.axes;
  if (held) {
    const along = { up: -y, down: y, left: -x, right: x }[held];
    const across = Math.abs(held === "up" || held === "down" ? x : y);
    if (along >= LET_GO && across <= along * TURN) return held;
  }
  if (Math.max(Math.abs(x), Math.abs(y)) < DEADZONE) return null;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? "left" : "right";
  return y < 0 ? "up" : "down";
}

/**
 * Transforme des relevés successifs en actions : un bouton agit à l'appui (pas tant qu'il reste
 * enfoncé), une direction maintenue se répète comme une touche fléchée.
 */
export class PadReader {
  private pressed = new Set<number>();
  private held: { dir: Direction; next: number; stick: boolean } | null = null;
  /** Tenus au retour sur Ludex : sans effet jusqu'à leur relâchement. */
  private muted = new Set<number>();
  private mutedStick = false;

  /** Vue et Menu enfoncés ensemble depuis le dernier relâchement des deux : leurs actions sont annulées. */
  private chorded = false;

  /**
   * De retour sur Ludex : ce qui est tenu l'a été pour le jeu (le bouton qui vient de le quitter,
   * souvent A) et n'agit pas.
   */
  resume(s: PadSnapshot) {
    this.pressed.clear();
    this.held = null;
    this.chorded = false;
    this.muted = new Set(s.pressed.flatMap((down, i) => (down ? [i] : [])));
    this.mutedStick = true;
  }

  private unmuted(s: PadSnapshot): PadSnapshot {
    for (const i of this.muted) if (!s.pressed[i]) this.muted.delete(i);
    if (this.mutedStick && s.axes.slice(0, 2).every((v) => Math.abs(v) < DEADZONE)) this.mutedStick = false;
    if (!this.muted.size && !this.mutedStick) return s;
    return { pressed: s.pressed.map((down, i) => down && !this.muted.has(i)), axes: this.mutedStick ? [] : s.axes };
  }

  update(seen: PadSnapshot, now: number): PadAction[] {
    const s = this.unmuted(seen);
    const actions: PadAction[] = [];
    for (const [i, action] of BUTTONS) {
      const down = s.pressed[i] === true;
      const was = this.pressed.has(i);
      if ((CHORD as readonly number[]).includes(i)) {
        // Relâché sans avoir fait la combinaison : son action habituelle.
        if (!down && was && !this.chorded) actions.push(action);
      } else if (down && !was) actions.push(action);
      if (down) this.pressed.add(i);
      else this.pressed.delete(i);
    }
    if (!this.chorded && CHORD.every((i) => this.pressed.has(i))) {
      this.chorded = true;
      actions.push("couch");
    }
    if (CHORD.every((i) => !this.pressed.has(i))) this.chorded = false;
    const dir = direction(s, this.held?.stick ? this.held.dir : null);
    const stick = !crossOf(s);
    if (!dir) {
      this.held = null;
    } else if (this.held?.dir !== dir) {
      this.held = { dir, next: now + REPEAT_DELAY, stick };
      actions.push(dir);
    } else {
      this.held.stick = stick;
      if (now >= this.held.next) {
        this.held.next = now + REPEAT_EVERY;
        actions.push(dir);
      }
    }
    return actions;
  }
}

/** Deux appareils qui font la même chose à moins de ce délai sont la même manette. */
const ECHO = 120;

/**
 * DS4Windows et ses semblables créent une manette Xbox virtuelle à côté de la vraie, et le
 * navigateur montre les deux : chaque appui compterait double.
 */
export class EchoGuard {
  private last = new Map<PadAction, { pad: number; at: number }>();

  fresh(pad: number, action: PadAction, now: number): boolean {
    const l = this.last.get(action);
    if (l && l.pad !== pad && now - l.at < ECHO) return false;
    this.last.set(action, { pad, at: now });
    return true;
  }
}

/** Axe où Chromium range la croix d'une manette sans marque (« hat switch »), et sa valeur au-delà de 1 quand elle est lâchée. */
const HAT = 9;
const HAT_OFF = 1.05;

/** Directions de la croix : -1 en haut, puis un huitième de tour tous les 2/7, dans le sens des aiguilles. */
function hatDirections(v: number): Direction[] {
  const step = ((v + 1) * 7) / 2;
  const i = Math.round(step);
  if (i < 0 || i > 7 || Math.abs(step - i) > 0.1) return [];
  return ([["up"], ["up", "right"], ["right"], ["right", "down"], ["down"], ["down", "left"], ["left"], ["left", "up"]] as Direction[][])[i];
}

/** Sous cette inclinaison, un axe est à son repos au centre, comme un stick lâché. */
const REST = 0.25;
/** Temps passé au centre avant qu'un axe compte comme un stick : une pédale ne fait qu'y passer. */
const REST_FOR = 200;
/** Direction tenue plus longtemps par un appareil inconnu : sans doute un axe ou un levier laissé là. */
const STUCK_AFTER = 5000;

/**
 * Filtre d'un appareil que le navigateur ne reconnaît pas (`mapping` vide) : manette sans marque,
 * joystick, ou volant absent de `isWheel`. Rien n'y dit à quoi sert un axe ou un bouton, donc
 * chacun doit d'abord être vu au repos. Un axe qui repose à fond ou un bouton déjà enfoncé n'agit pas.
 */
export class RestGate {
  /** Avant son premier rapport, Chromium donne un appareil tout à zéro : ce n'est pas un repos. */
  private awake = false;
  private released = new Set<number>();
  private centered = new Map<number, number>();
  private sticks = new Set<number>();
  private tilted = new Map<string, number>();
  /** La croix a été vue lâchée : l'axe en est bien une. */
  private hat = false;

  /** Tout est à revoir au repos (Ludex a perdu le focus : on a pu jouer entre-temps). */
  rearm() {
    this.released.clear();
    this.centered.clear();
    this.sticks.clear();
    this.tilted.clear();
  }

  filter(s: PadSnapshot, now: number): PadSnapshot {
    this.awake ||= s.pressed.some(Boolean) || s.axes.some((v) => v !== 0);
    if (!this.awake) return { pressed: [], axes: [] };
    const pressed = this.withHat(s).map((down, i) => {
      if (!down) this.released.add(i);
      else if (DPAD.some(([d]) => d === i) && this.stuck(`b${i}`, this.released.has(i), now)) this.released.delete(i);
      if (!down) this.tilted.delete(`b${i}`);
      return down && this.released.has(i);
    });
    const axes = s.axes.slice(0, 2).map((v, i) => {
      if (Math.abs(v) >= REST) this.centered.delete(i);
      else if (!this.centered.has(i)) this.centered.set(i, now);
      else if (now - this.centered.get(i)! >= REST_FOR) this.sticks.add(i);
      if (Math.abs(v) < DEADZONE) this.tilted.delete(`a${i}`);
      else if (this.stuck(`a${i}`, this.sticks.has(i), now)) this.sticks.delete(i);
      return this.sticks.has(i) ? v : 0;
    });
    return { pressed, axes };
  }

  private withHat(s: PadSnapshot): boolean[] {
    const v = s.axes[HAT] ?? 0;
    this.hat ||= v > HAT_OFF;
    if (!this.hat) return s.pressed;
    const on = hatDirections(v);
    const pressed = Array.from({ length: Math.max(s.pressed.length, 16) }, (_, i) => s.pressed[i] ?? false);
    for (const [i, dir] of DPAD) pressed[i] ||= on.includes(dir);
    return pressed;
  }

  /** Vrai quand une direction acceptée est tenue depuis trop longtemps. */
  private stuck(key: string, accepted: boolean, now: number): boolean {
    if (!accepted) return false;
    if (!this.tilted.has(key)) this.tilted.set(key, now);
    return now - this.tilted.get(key)! >= STUCK_AFTER;
  }
}

/** Rythme de lecture, sans passer par les images de la page : `requestAnimationFrame` la ferait redessiner sans fin. */
const READ_EVERY = 16;
/** Sans le focus, on vérifie seulement qu'une manette est toujours là. */
const IDLE_EVERY = 1000;

/**
 * Écoute les manettes branchées et appelle `onAction` à chaque action. Rien n'est lu tant
 * qu'aucune manette n'a été détectée, ni quand Ludex n'a pas le focus (un jeu lancé au premier
 * plan ne doit pas piloter la bibliothèque). Un volant n'est pas une manette (`isWheel`), un
 * appareil inconnu passe par `RestGate`. Renvoie vrai si une manette est branchée.
 */
export function useGamepad(onAction: (action: PadAction) => void): boolean {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onAction);
  handler.current = onAction;

  useEffect(() => {
    if (!("getGamepads" in navigator)) return;
    const readers = new Map<number, { id: string; reader: PadReader; gate: RestGate | null }>();
    let echo = new EchoGuard();
    let timer = 0;
    let away = false;

    const pads = () => (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected && !isWheel(p.id));
    const tick = () => {
      timer = 0;
      const list = pads();
      if (list.length === 0) {
        readers.clear();
        setConnected(false);
        return;
      }
      if (!document.hasFocus() || document.hidden) {
        away = true;
        timer = window.setTimeout(tick, IDLE_EVERY);
        return;
      }
      timer = window.setTimeout(tick, READ_EVERY);
      const now = performance.now();
      const back = away;
      away = false;
      if (back) echo = new EchoGuard();
      // Débranché puis rebranché : comme un appareil neuf.
      for (const i of readers.keys()) if (!list.some((p) => p.index === i)) readers.delete(i);
      for (const pad of list) {
        let known = readers.get(pad.index);
        if (known?.id !== pad.id) readers.set(pad.index, (known = { id: pad.id, reader: new PadReader(), gate: pad.mapping === "standard" ? null : new RestGate() }));
        const { reader, gate } = known;
        const seen = snapshot(pad);
        if (back) {
          gate?.rearm();
          reader.resume(seen);
        }
        const actions = reader.update(gate ? gate.filter(seen, now) : seen, now).filter((a) => echo.fresh(pad.index, a, now));
        if (actions.length) {
          lastPad = padFamily(pad.id);
          actions.forEach((a) => handler.current(a));
        }
      }
    };
    const start = () => {
      if (!pads().length) return;
      setConnected(true);
      if (!timer) tick();
    };
    // Un jeu en plein écran peut figer la page avant qu'un relevé ait vu le focus partir.
    const leave = () => {
      away = true;
    };
    const comeBack = () => {
      if (!timer) return;
      clearTimeout(timer);
      tick();
    };

    window.addEventListener("gamepadconnected", start);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", comeBack);
    start();
    return () => {
      window.removeEventListener("gamepadconnected", start);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", comeBack);
      clearTimeout(timer);
    };
  }, []);

  return connected;
}
