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

/** Direction demandée : la croix d'abord, sinon l'axe dominant du stick gauche. */
function direction(s: PadSnapshot): Direction | null {
  for (const [i, dir] of DPAD) if (s.pressed[i]) return dir;
  const [x = 0, y = 0] = s.axes;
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
  private held: { dir: Direction; next: number } | null = null;

  /** Vue et Menu enfoncés ensemble depuis le dernier relâchement des deux : leurs actions sont annulées. */
  private chorded = false;

  update(s: PadSnapshot, now: number): PadAction[] {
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
    const dir = direction(s);
    if (!dir) {
      this.held = null;
    } else if (this.held?.dir !== dir) {
      this.held = { dir, next: now + REPEAT_DELAY };
      actions.push(dir);
    } else if (now >= this.held.next) {
      this.held.next = now + REPEAT_EVERY;
      actions.push(dir);
    }
    return actions;
  }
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
    const pressed = s.pressed.map((down, i) => {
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

  /** Vrai quand une direction acceptée est tenue depuis trop longtemps. */
  private stuck(key: string, accepted: boolean, now: number): boolean {
    if (!accepted) return false;
    if (!this.tilted.has(key)) this.tilted.set(key, now);
    return now - this.tilted.get(key)! >= STUCK_AFTER;
  }
}

/**
 * Écoute les manettes branchées et appelle `onAction` à chaque action. Rien n'est lu tant
 * qu'aucune manette n'a été détectée, et rien n'agit quand Ludex n'a pas le focus (un jeu
 * lancé au premier plan ne doit pas piloter la bibliothèque). Un volant n'est pas une manette
 * (`isWheel`), un appareil inconnu passe par `RestGate`. Renvoie vrai si une manette est branchée.
 */
export function useGamepad(onAction: (action: PadAction) => void): boolean {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onAction);
  handler.current = onAction;

  useEffect(() => {
    if (!("getGamepads" in navigator)) return;
    const readers = new Map<number, { id: string; reader: PadReader; gate: RestGate | null }>();
    let frame = 0;

    const pads = () => (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected && !isWheel(p.id));
    const loop = (now: number) => {
      const list = pads();
      if (list.length === 0) {
        frame = 0;
        readers.clear();
        setConnected(false);
        return;
      }
      // Sans le focus, les relevés sont lus mais ignorés : un bouton tenu au retour n'agit pas.
      const active = document.hasFocus() && !document.hidden;
      // Débranché puis rebranché : comme un appareil neuf.
      for (const i of readers.keys()) if (!list.some((p) => p.index === i)) readers.delete(i);
      for (const pad of list) {
        let known = readers.get(pad.index);
        if (known?.id !== pad.id) readers.set(pad.index, (known = { id: pad.id, reader: new PadReader(), gate: pad.mapping === "standard" ? null : new RestGate() }));
        const { reader, gate } = known;
        if (!active) gate?.rearm();
        const seen = snapshot(pad);
        const actions = reader.update(gate ? gate.filter(seen, now) : seen, now);
        if (active && actions.length) {
          lastPad = padFamily(pad.id);
          actions.forEach((a) => handler.current(a));
        }
      }
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!pads().length) return;
      setConnected(true);
      if (!frame) frame = requestAnimationFrame(loop);
    };

    window.addEventListener("gamepadconnected", start);
    start();
    return () => {
      window.removeEventListener("gamepadconnected", start);
      cancelAnimationFrame(frame);
    };
  }, []);

  return connected;
}
