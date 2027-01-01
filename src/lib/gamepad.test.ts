import { describe, expect, it } from "vitest";
import { EchoGuard, isWheel, padFamily, padName, PadReader, RestGate, type PadAction, type PadSnapshot } from "./gamepad";

/** Relevé : boutons enfoncés (numéros du « standard mapping ») et stick gauche. */
const releve = (boutons: number[] = [], x = 0, y = 0): PadSnapshot => {
  const pressed = Array.from({ length: 17 }, (_, i) => boutons.includes(i));
  return { pressed, axes: [x, y, 0, 0] };
};

describe("padFamily et padName : noms des boutons selon la manette", () => {
  it("reconnaît la manette à son nom ou à son fabricant", () => {
    expect(padFamily("Xbox 360 Controller (XInput STANDARD GAMEPAD)")).toBe("xbox");
    expect(padFamily("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("playstation");
    expect(padFamily("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)")).toBe("playstation");
    expect(padFamily("Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)")).toBe("nintendo");
    expect(padFamily("")).toBe("xbox");
  });
  it("le bouton du bas est ✕ chez Sony et B chez Nintendo", () => {
    expect((["A", "B", "RB"] as const).map((k) => padName(k, "xbox"))).toEqual(["A", "B", "RB"]);
    expect((["A", "B", "RB"] as const).map((k) => padName(k, "playstation"))).toEqual(["✕", "○", "R1"]);
    expect((["A", "B", "RB"] as const).map((k) => padName(k, "nintendo"))).toEqual(["B", "A", "R"]);
  });
  it("Vue et Menu : nom traduit quand la manette n'en a pas d'autre", () => {
    expect(padName("menu", "xbox")).toBeNull();
    expect(padName("view", "playstation")).toBeNull();
    expect(padName("menu", "playstation")).toBe("Options");
    expect(padName("view", "nintendo")).toBe("−");
  });
});

describe("PadReader", () => {
  it("un bouton agit à l'appui, pas tant qu'il reste enfoncé", () => {
    const pad = new PadReader();
    expect(pad.update(releve([0]), 0)).toEqual(["confirm"]);
    expect(pad.update(releve([0]), 16)).toEqual([]);
    expect(pad.update(releve(), 32)).toEqual([]);
    expect(pad.update(releve([0]), 48)).toEqual(["confirm"]);
  });
  it("boutons de la manette Xbox", () => {
    const pad = new PadReader();
    expect(pad.update(releve([1, 2, 3, 4, 5, 6, 7]), 0)).toEqual([
      "back",
      "details",
      "favorite",
      "prevSection",
      "nextSection",
      "prevFilter",
      "nextFilter",
    ]);
  });
  it("Vue et Menu agissent au relâchement", () => {
    const pad = new PadReader();
    expect(pad.update(releve([8]), 0)).toEqual([]);
    expect(pad.update(releve(), 16)).toEqual(["nextSort"]);
    expect(pad.update(releve([9]), 32)).toEqual([]);
    expect(pad.update(releve(), 48)).toEqual(["menu"]);
  });
  it("Vue + Menu ensemble : mode canapé, sans leurs actions", () => {
    const pad = new PadReader();
    expect(pad.update(releve([8]), 0)).toEqual([]);
    expect(pad.update(releve([8, 9]), 16)).toEqual(["couch"]);
    expect(pad.update(releve([8, 9]), 32)).toEqual([]);
    expect(pad.update(releve([8]), 48)).toEqual([]);
    expect(pad.update(releve(), 64)).toEqual([]);
    // Puis chacun retrouve son action.
    pad.update(releve([9]), 80);
    expect(pad.update(releve(), 96)).toEqual(["menu"]);
  });
  it("enfoncés dans le même relevé : mode canapé une seule fois", () => {
    const pad = new PadReader();
    expect(pad.update(releve([8, 9]), 0)).toEqual(["couch"]);
    expect(pad.update(releve(), 16)).toEqual([]);
  });
  it("bouton Guide : mode canapé", () => {
    expect(new PadReader().update(releve([16]), 0)).toEqual(["couch"]);
  });
  it("clics des sticks ignorés", () => {
    expect(new PadReader().update(releve([10, 11]), 0)).toEqual([]);
  });
  it("direction maintenue : un pas, puis répétition après le délai, puis au rythme", () => {
    const pad = new PadReader();
    expect(pad.update(releve([13]), 0)).toEqual(["down"]);
    expect(pad.update(releve([13]), 200)).toEqual([]);
    expect(pad.update(releve([13]), 380)).toEqual(["down"]);
    expect(pad.update(releve([13]), 450)).toEqual([]);
    expect(pad.update(releve([13]), 490)).toEqual(["down"]);
  });
  it("changer de direction ou relâcher remet le délai à zéro", () => {
    const pad = new PadReader();
    pad.update(releve([15]), 0);
    expect(pad.update(releve([14]), 10)).toEqual(["left"]);
    expect(pad.update(releve(), 20)).toEqual([]);
    expect(pad.update(releve([14]), 30)).toEqual(["left"]);
  });
  it("stick gauche : zone morte, axe dominant", () => {
    const pad = new PadReader();
    expect(pad.update(releve([], 0.4, 0.3), 0)).toEqual([]);
    expect(pad.update(releve([], -0.9, 0.6), 10)).toEqual(["left"]);
    expect(new PadReader().update(releve([], 0.2, -0.8), 0)).toEqual(["up"]);
  });
  it("stick qui tremble autour du seuil : un seul pas", () => {
    const pad = new PadReader();
    expect([0.52, 0.47, 0.51, 0.45, 0.53].flatMap((y, i) => pad.update(releve([], 0, y), i * 16))).toEqual(["down"]);
    expect(pad.update(releve([], 0, 0.3), 100)).toEqual([]);
    expect(pad.update(releve([], 0, 0.6), 116)).toEqual(["down"]);
  });
  it("stick en diagonale : garde sa direction tant que l'autre axe ne l'emporte pas nettement", () => {
    const pad = new PadReader();
    expect([[0.7, 0.71], [0.71, 0.7], [0.72, 0.69], [0.69, 0.72]].flatMap(([x, y], i) => pad.update(releve([], x, y), i * 16))).toEqual(["down"]);
    expect(pad.update(releve([], 0.9, 0.4), 80)).toEqual(["right"]);
    expect(pad.update(releve([], -0.9, 0.4), 96)).toEqual(["left"]);
  });
  it("lâcher la croix s'arrête, même avec un stick un peu penché", () => {
    const pad = new PadReader();
    expect(pad.update(releve([13], 0, 0.4), 0)).toEqual(["down"]);
    expect(pad.update(releve([], 0, 0.4), 500)).toEqual([]);
  });
  it("de retour d'une partie, ce qui est encore tenu n'agit qu'une fois relâché", () => {
    const pad = new PadReader();
    pad.update(releve([0]), 0);
    const tenu = releve([0, 8, 13], 0, 1);
    pad.resume(tenu);
    expect(pad.update(tenu, 5000)).toEqual([]);
    expect(pad.update(tenu, 9000)).toEqual([]);
    expect(pad.update(releve(), 9016)).toEqual([]);
    expect(pad.update(releve([0], 0, 1), 9032)).toEqual(["confirm", "down"]);
  });
  it("de retour d'une partie, un autre bouton agit tout de suite", () => {
    const pad = new PadReader();
    pad.resume(releve([0]));
    expect(pad.update(releve([0, 1]), 16)).toEqual(["back"]);
  });
  it("la croix passe avant le stick", () => {
    expect(new PadReader().update(releve([12], 0.9, 0), 0)).toEqual(["up"]);
  });
});

describe("isWheel : volants et pédaliers, jamais lus", () => {
  it("reconnaît un volant à son nom, à son type XInput ou à son fabricant", () => {
    for (const id of [
      "G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)",
      "Xbox 360 Controller (XInput STANDARD WHEEL)",
      "FANATEC Wheel (Vendor: 0eb7 Product: 0020)",
      "Unknown Gamepad (Vendor: 046d Product: c266)",
      "Unknown Gamepad (Vendor: 044f Product: b66e)",
      "Unknown Gamepad (Vendor: 346e Product: 0004)",
    ])
      expect(isWheel(id), id).toBe(true);
  });
  it("laisse les manettes et les joysticks", () => {
    for (const id of [
      "Xbox 360 Controller (XInput STANDARD GAMEPAD)",
      "Xbox 360 Controller (XInput STANDARD ARCADE_STICK)",
      "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
      "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)",
      "Logitech Dual Action (STANDARD GAMEPAD Vendor: 046d Product: c216)",
      "Generic USB Joystick (Vendor: 0079 Product: 0006)",
      "Unknown Gamepad (Vendor: 044f Product: b320)",
      "",
    ])
      expect(isWheel(id), id).toBe(false);
  });
});

describe("EchoGuard : une manette vue deux fois", () => {
  it("la même action d'un second appareil est un écho, pas celle du même appareil", () => {
    const echo = new EchoGuard();
    expect(echo.fresh(0, "down", 0)).toBe(true);
    expect(echo.fresh(1, "down", 30)).toBe(false);
    expect(echo.fresh(1, "confirm", 30)).toBe(true);
    expect(echo.fresh(0, "down", 110)).toBe(true);
    expect(echo.fresh(1, "down", 140)).toBe(false);
  });
  it("deux manettes utilisées chacune leur tour marchent toutes les deux", () => {
    const echo = new EchoGuard();
    expect(echo.fresh(0, "down", 0)).toBe(true);
    expect(echo.fresh(1, "down", 300)).toBe(true);
  });
});

describe("RestGate : appareil que le navigateur ne reconnaît pas", () => {
  /** Joue une suite de relevés (durée en ms, un relevé toutes les 16 ms) et rend les actions. */
  const appareil = () => {
    const gate = new RestGate();
    const pad = new PadReader();
    let now = 0;
    return {
      gate,
      tenir(s: PadSnapshot, ms: number): PadAction[] {
        const actions: PadAction[] = [];
        for (const fin = now + ms; now < fin; now += 16) actions.push(...pad.update(gate.filter(s, now), now));
        return actions;
      },
    };
  };
  /** Stick lâché d'une manette sans marque : jamais tout à fait zéro. */
  const repos = releve([], 0.004, 0.004);

  it("une pédale qui repose à fond ne fait pas défiler, même après un rapport tout à zéro", () => {
    const volant = appareil();
    expect(volant.tenir(releve(), 1000)).toEqual([]);
    expect(volant.tenir(releve([], 0, 1), 10000)).toEqual([]);
    // Pédale enfoncée puis relâchée : elle ne fait que passer au centre.
    expect(volant.tenir(releve([], 0, 0.1), 100)).toEqual([]);
    expect(volant.tenir(releve([], 0, -1), 1000)).toEqual([]);
    expect(volant.tenir(releve([], 0, 1), 1000)).toEqual([]);
  });
  it("un rapport déjà engagé ne valide rien et ne fait pas défiler", () => {
    const volant = appareil();
    expect(volant.tenir(releve([0, 8, 13]), 10000)).toEqual([]);
    expect(volant.tenir(releve(), 100)).toEqual([]);
    expect(volant.tenir(releve([0]), 100)).toEqual(["confirm"]);
  });
  it("une vraie manette sans marque garde ses boutons et son stick", () => {
    const manette = appareil();
    expect(manette.tenir(repos, 300)).toEqual([]);
    expect(manette.tenir(releve([0], 0.004, 0.004), 100)).toEqual(["confirm"]);
    expect(manette.tenir(releve([], 0, 1), 100)).toEqual(["down"]);
    expect(manette.tenir(releve([], -1, 0), 100)).toEqual(["left"]);
    expect(manette.tenir(releve([], 0, 1), 1000).length).toBeGreaterThan(5);
    expect(manette.tenir(repos, 100)).toEqual([]);
    expect(manette.tenir(releve([12]), 100)).toEqual(["up"]);
  });
  it("direction tenue sans fin : s'arrête, puis repart une fois revenue au repos", () => {
    for (const [tenu, action] of [
      [releve([], 0, 1), "down"],
      [releve([12], 0.004, 0.004), "up"],
    ] as const) {
      const manette = appareil();
      manette.tenir(repos, 300);
      expect(manette.tenir(tenu, 5200).length).toBeGreaterThan(30);
      expect(manette.tenir(tenu, 10000)).toEqual([]);
      manette.tenir(repos, 300);
      expect(manette.tenir(tenu, 100)).toEqual([action]);
    }
  });
  it("de retour sur Ludex après une partie, tout est à revoir au repos", () => {
    const volant = appareil();
    volant.tenir(repos, 300);
    volant.gate.rearm();
    expect(volant.tenir(releve([1], 0.8, 0), 1000)).toEqual([]);
    volant.tenir(repos, 300);
    expect(volant.tenir(releve([1]), 100)).toEqual(["back"]);
  });
  it("croix rangée sur l'axe 9 : lue une fois vue lâchée", () => {
    const croix = (v: number): PadSnapshot => ({ pressed: Array(12).fill(false), axes: [0.004, 0.004, 0, 0, 0, 0, 0, 0, 0, v] });
    const manette = appareil();
    expect(manette.tenir(croix(0), 300)).toEqual([]);
    expect(manette.tenir(croix(-1), 300)).toEqual([]);
    expect(manette.tenir(croix(9 / 7), 100)).toEqual([]);
    for (const [v, action] of [
      [-1, "up"],
      [-3 / 7, "right"],
      [1 / 7, "down"],
      [5 / 7, "left"],
    ] as const) {
      expect(manette.tenir(croix(v), 100), action).toEqual([action]);
      expect(manette.tenir(croix(9 / 7), 100)).toEqual([]);
    }
  });
});
