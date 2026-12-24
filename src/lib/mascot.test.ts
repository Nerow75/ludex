import { describe, expect, it } from "vitest";
import { artScale, bump, hasSettled, mascotFrame, mascotState, playScene, SCENES, stepMascot, stillFrame, track, type MascotScene, type MascotState } from "./mascot";

const NAMES = Object.keys(SCENES) as MascotScene[];
const FRAME = 1 / 30;

function run(state: MascotState, seconds: number): MascotState {
  for (let t = 0; t < seconds; t += FRAME) state = stepMascot(state, FRAME);
  return state;
}

function duration(scene: MascotScene, loops: number, focused: boolean): number {
  let state = mascotState(scene);
  let seconds = 0;
  while (!hasSettled(state, loops, focused) && seconds < 200) {
    state = stepMascot(state, FRAME);
    seconds += FRAME;
  }
  return seconds;
}

describe("courbes du chat", () => {
  it("garde la première et la dernière valeur hors des repères", () => {
    expect(track(-1, [0, 2], [1, 4])).toBe(2);
    expect(track(0.5, [0, 2], [1, 4])).toBe(3);
    expect(track(9, [0, 2], [1, 4])).toBe(4);
  });

  it("fait une bosse entre deux instants et rien autour", () => {
    expect(bump(0.9, 1, 2)).toBe(0);
    expect(bump(1.5, 1, 2)).toBeCloseTo(1);
    expect(bump(2.1, 1, 2)).toBe(0);
  });
});

describe("scènes du chat", () => {
  it("donne des valeurs finies pendant toute la durée de chaque scène", () => {
    for (const name of NAMES) {
      let state = mascotState(name);
      for (let t = 0; t < SCENES[name].length * 2; t += FRAME) {
        state = stepMascot(state, FRAME);
        for (const value of Object.values(mascotFrame(state))) expect(value === undefined || typeof value !== "number" || Number.isFinite(value)).toBe(true);
      }
    }
  });

  it("s'arrête toujours, à la fin du nombre de tours demandé", () => {
    for (const name of NAMES) {
      const { length, end } = SCENES[name];
      expect(duration(name, 3, true)).toBeCloseTo(length * 2 + end, 0);
    }
  });

  it("finit le tour en cours quand la fenêtre n'est plus active", () => {
    for (const name of NAMES) expect(duration(name, 24, false)).toBeLessThanOrEqual(SCENES[name].end + 2 * FRAME);
  });

  it("dort les yeux fermés et se réveille pour dire bonjour", () => {
    const asleep = run(mascotState("sleep"), 1);
    expect(asleep.pose.lid).toBeLessThan(0.1);
    expect(mascotFrame(asleep).sleep).toBeDefined();
    const awake = run(playScene(asleep, "hello"), 1.6);
    expect(awake.pose.lid).toBeGreaterThan(0.9);
    expect(awake.pose.wave).toBeGreaterThan(0.7);
    expect(mascotFrame(awake).sleep).toBeUndefined();
  });

  it("finit la fête avec la coupe, sans confettis en l'air", () => {
    const end = run(mascotState("success"), SCENES.success.end);
    expect(mascotFrame(end).trophy).toBeCloseTo(1);
    expect(mascotFrame(end).confetti).toBeGreaterThan(2.2);
  });

  it("ne saute pas quand l'app a été figée longtemps", () => {
    expect(stepMascot(mascotState("run"), 60).time).toBeLessThan(0.1);
  });

  it("a une pose fixe complète pour les animations réduites", () => {
    for (const name of NAMES) expect(stillFrame(name).lid).toBeDefined();
    expect(stillFrame("sleep").lid).toBe(0);
    expect(stillFrame("lost").question).toBeGreaterThan(0.9);
  });

  it("tombe sur un nombre entier de pixels de l'écran", () => {
    for (const ratio of [1, 1.25, 1.5, 1.75, 2]) expect((artScale(2, ratio) * ratio) % 1).toBeCloseTo(0);
    expect(artScale(0.2, 1)).toBe(1);
  });
});
