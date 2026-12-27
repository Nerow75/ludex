import { describe, expect, it, vi } from "vitest";
import { createClipStage } from "./clips";

const banniere = { nom: "bannière" };
const fiche = { nom: "fiche" };

describe("tour des extraits vidéo", () => {
  it("laisse jouer le dernier arrivé, puis rend le tour au précédent", () => {
    const scene = createClipStage();
    scene.enter(banniere);
    expect(scene.isTurn(banniere)).toBe(true);
    const quitter = scene.enter(fiche);
    expect([scene.isTurn(banniere), scene.isTurn(fiche)]).toEqual([false, true]);
    quitter();
    expect([scene.isTurn(banniere), scene.isTurn(fiche)]).toEqual([true, false]);
  });

  it("garde le tour du dernier quand un ancien part", () => {
    const scene = createClipStage();
    const quitter = scene.enter(banniere);
    scene.enter(fiche);
    quitter();
    expect(scene.isTurn(fiche)).toBe(true);
  });

  it("arrête tout pendant une partie, puis reprend", () => {
    const scene = createClipStage();
    scene.enter(banniere);
    scene.hold(true);
    expect(scene.isTurn(banniere)).toBe(false);
    scene.hold(false);
    expect(scene.isTurn(banniere)).toBe(true);
  });

  it("prévient à chaque changement, jamais après le désabonnement", () => {
    const scene = createClipStage();
    const prevenu = vi.fn();
    const arreter = scene.subscribe(prevenu);
    const quitter = scene.enter(banniere);
    scene.hold(true);
    scene.hold(true);
    expect(prevenu).toHaveBeenCalledTimes(2);
    arreter();
    quitter();
    expect(prevenu).toHaveBeenCalledTimes(2);
  });
});
