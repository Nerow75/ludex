const TAU = Math.PI * 2;

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const lerp = (from: number, to: number, at: number) => from + (to - from) * at;

type Key = readonly [time: number, value: number];

export function track(t: number, ...keys: Key[]): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i += 1) {
    const [end, to] = keys[i];
    const [start, from] = keys[i - 1];
    if (t < end) {
      const u = (t - start) / (end - start);
      return lerp(from, to, u * u * (3 - 2 * u));
    }
  }
  return keys[keys.length - 1][1];
}

export const bump = (t: number, start: number, end: number) => (t < start || t > end ? 0 : Math.sin(((t - start) / (end - start)) * Math.PI));

const REST = {
  x: 0,
  y: 0,
  squash: 0,
  stand: 0,
  headX: 0,
  headY: 0,
  tilt: 0,
  lookX: 0,
  lookY: 0,
  lid: 1,
  happy: 0,
  earLeft: 0,
  earRight: 0,
  tail: 0,
  curl: 1,
  wave: 0,
  waveSwing: 0,
  mouth: 0,
  crouch: 0,
  wiggle: 0,
};

export type Pose = typeof REST;
type Joint = keyof Pose;

export interface Props {
  ball?: number;
  trophy?: number;
  confetti?: number;
  sleep?: number;
  question?: number;
  play?: number;
  press?: number;
  jet?: number;
  run?: number;
}

export type Frame = Pose & Props;
type Beat = Partial<Pose> & Props & { snap?: boolean };

export type MascotScene = "idle" | "hello" | "search" | "success" | "launch" | "run" | "sleep" | "lost";

interface Scene {
  length: number;
  still: number;
  end: number;
  at: (t: number) => Beat;
}

const between = (t: number, start: number, end: number) => t > start && t < end;

export const SCENES: Record<MascotScene, Scene> = {
  idle: {
    length: 9,
    still: 0,
    end: 9,
    at: (t) => ({
      squash: 0.012 * Math.sin((t * TAU) / 3),
      lid: 1 - Math.max(bump(t, 2.1, 2.3), bump(t, 5.4, 5.58), bump(t, 5.66, 5.84)),
      lookX: track(t, [2.4, 0], [2.7, 0.9], [4.2, 0.9], [4.6, -0.8], [6.2, -0.8], [6.6, 0]),
      lookY: track(t, [2.4, 0], [2.7, -0.2], [4.2, -0.2], [4.6, 0.2], [6.2, 0.2], [6.6, 0]),
      tilt: track(t, [2.5, 0], [2.9, 0.06], [4.2, 0.06], [4.8, -0.07], [6.2, -0.07], [6.8, 0]),
      earRight: 0.5 * (bump(t, 3.3, 3.45) + bump(t, 3.5, 3.65)),
      earLeft: 0.5 * bump(t, 7.4, 7.55),
      tail: 0.16 * Math.sin((t * TAU) / 4.5),
    }),
  },
  hello: {
    length: 4,
    still: 1.6,
    end: 4,
    at: (t) => ({
      stand: track(t, [0.05, 0], [0.35, 1], [3.3, 1], [3.7, 0]),
      squash: track(t, [0, 0], [0.12, 0.08], [0.3, -0.08], [0.5, 0]),
      wave: track(t, [0.45, 0], [0.75, 1], [2.6, 1], [2.95, 0]),
      waveSwing: Math.sin(t * TAU * 2.1),
      happy: between(t, 0.55, 3) ? 1 : 0,
      tilt: track(t, [0.4, 0], [0.8, -0.13], [2.6, -0.13], [3, 0]),
      tail: track(t, [0.1, 0], [0.5, 1], [3.2, 1], [3.7, 0]) + 0.12 * Math.sin(t * TAU * 1.6),
      mouth: track(t, [0.5, 0], [0.8, 1], [2.6, 1], [3, 0]),
      headY: -3 * track(t, [0.2, 0], [0.5, 1], [3, 1], [3.4, 0]),
    }),
  },
  search: {
    length: 2.6,
    still: 0.65,
    end: 0.65,
    at: (t) => {
      const side = Math.cos((t / 2.6) * TAU);
      return {
        ball: side,
        lookX: -side,
        lookY: 0.75,
        headX: -side * 3,
        headY: 5,
        tilt: -side * 0.1,
        wave: (0.3 * Math.max(0, side - 0.55)) / 0.45,
        waveSwing: 1,
        tail: 0.14 * Math.sin((t * TAU) / 1.3),
        earLeft: -0.12,
        earRight: -0.12,
      };
    },
  },
  success: {
    length: 4,
    still: 3.35,
    end: 3.35,
    at: (t) => {
      const jump = (t - 0.5) / 0.75;
      const proud = between(t, 1.3, 3.4);
      return {
        snap: true,
        crouch: track(t, [0.05, 0], [0.4, 1], [0.52, 0]),
        y: between(jump, 0, 1) ? 264 * jump * (1 - jump) : bump(t, 1.55, 1.95) * 13,
        squash: track(t, [0.05, 0], [0.42, 0.2], [0.56, -0.17], [0.9, -0.05], [1.22, -0.08], [1.33, 0.24], [1.55, 0]),
        stand: track(t, [0.4, 0], [0.6, 1], [3.4, 1], [3.8, 0]),
        happy: between(t, 0.55, 3.5) ? 1 : 0,
        mouth: between(t, 0.55, 3.4) ? 1 : 0,
        tail: track(t, [0.4, 0], [0.7, 1], [3.3, 1], [3.8, 0]) + 0.15 * Math.sin(t * TAU * 1.8),
        lookY: proud ? -0.7 : 0,
        headY: proud ? 3 : 0,
        wave: track(t, [1.5, 0], [1.7, 0.8], [3, 0.8], [3.3, 0]),
        waveSwing: Math.sin(t * TAU * 2),
        trophy: track(t, [1.05, 0], [1.35, 1.15], [1.5, 1], [3.4, 1], [3.65, 0]),
        confetti: t - 1.1,
      };
    },
  },
  launch: {
    length: 4.6,
    still: 0.4,
    end: 4.6,
    at: (t) => {
      const leap = clamp((t - 1.35) / 0.42);
      const rise = clamp((t - 1.98) / 0.4);
      const fall = clamp((t - 2.75) / 0.38);
      const grin = between(t, 3.3, 4.3);
      return {
        snap: true,
        lookX: t < 2.7 ? 1 : 0,
        lookY: t < 1.8 ? 0.25 : t < 2.7 ? -0.9 : 0,
        crouch: track(t, [0.15, 0], [0.5, 1], [1.28, 1], [1.36, 0]),
        wiggle: between(t, 0.55, 1.28) ? Math.sin(t * TAU * 3.4) : 0,
        tilt: track(t, [0.2, 0], [0.5, 0.1], [1.3, 0.12], [1.5, -0.08], [1.8, 0]),
        x: t < 2.75 ? 72 * leap : 0,
        y:
          t < 1.35
            ? 0
            : t < 2.75
              ? 20 * leap + 34 * Math.sin(leap * Math.PI) - (between(t, 1.77, 1.98) ? 9 : 0) + 340 * rise * rise
              : fall < 1
                ? 300 * (1 - fall * fall)
                : bump(t, 3.36, 3.58) * 8,
        squash: track(t, [1.28, 0], [1.42, -0.15], [1.76, 0], [1.84, 0.24], [1.95, 0.24], [2.05, -0.2], [2.7, -0.2], [3.1, -0.16], [3.19, 0.27], [3.42, -0.03], [3.55, 0]),
        stand: between(t, 1.33, 3.15) ? 1 : 0,
        happy: grin ? 1 : 0,
        mouth: grin || between(t, 1.98, 2.75) ? 1 : 0,
        tail: track(t, [0.2, 0], [0.55, 0.35], [1.3, 0.35], [1.5, 0.05], [3.1, 0.05], [3.4, 0.95], [4.2, 0]) + (t < 1.3 ? 0.12 * Math.sin(t * TAU * 1.8) : 0),
        play: t < 2.5 ? track(t, [0.05, 0], [0.3, 1.12], [0.42, 1], [2.2, 1], [2.45, 0]) : 0,
        press: track(t, [1.76, 0], [1.82, 1], [1.96, 1], [2.02, 0]),
        jet: between(t, 1.98, 2.6) ? t - 1.98 : undefined,
      };
    },
  },
  run: {
    length: 2.4,
    still: 0.2,
    end: 0.2,
    at: (t) => {
      const stride = (t * TAU) / 0.6;
      const ears = 0.16 + 0.14 * Math.sin(stride * 2);
      return {
        run: stride,
        stand: 0.8,
        y: Math.max(0, Math.sin(stride * 2)) * 5,
        squash: -0.03 * Math.sin(stride * 2),
        tilt: 0.03 * Math.sin(stride * 2 + 1),
        headY: 2 * Math.sin(stride * 2 + 0.8),
        lookX: -0.6,
        lookY: 0.05,
        tail: 0.72 + 0.13 * Math.sin(stride),
        earLeft: ears,
        earRight: ears,
        mouth: 1,
        lid: 1 - bump(t, 1.5, 1.66),
      };
    },
  },
  sleep: {
    length: 5,
    still: 2.5,
    end: 5,
    at: (t) => ({
      sleep: t / 5,
      lid: 0,
      headX: -2,
      headY: 33,
      tilt: -0.1,
      squash: 0.028 * Math.sin((t * TAU) / 5),
      earLeft: 0.35,
      earRight: 0.35 + 0.4 * bump(t, 3.1, 3.25),
      tail: -0.35,
      curl: 1.25,
      lookY: 0.3,
    }),
  },
  lost: {
    length: 4,
    still: 1.2,
    end: 1.2,
    at: (t) => ({
      tilt: track(t, [0.2, 0], [0.5, 0.24], [1.9, 0.24], [2.2, -0.2], [3.4, -0.2], [3.7, 0]),
      earLeft: track(t, [0.2, 0], [0.5, 0.75], [3.4, 0.75], [3.7, 0]),
      lookX: track(t, [0.2, 0], [0.5, 0.5], [1.9, 0.5], [2.2, -0.5], [3.4, -0.5], [3.7, 0]),
      lookY: -0.35,
      lid: 1.12 - Math.max(bump(t, 1.95, 2.12), bump(t, 3.4, 3.55)),
      tail: 0.3 + 0.1 * Math.sin((t * TAU) / 1.4),
      wave: track(t, [2.2, 0], [2.5, 0.42], [3.2, 0.42], [3.5, 0]),
      waveSwing: 0.4 * Math.sin(t * TAU * 1.5),
      question: track(t, [0.4, 0], [0.65, 1.2], [0.8, 1], [3.3, 1], [3.6, 0]),
    }),
  },
};

const SPRINGS: Partial<Record<Joint, readonly [stiffness: number, damping: number]>> = {
  tilt: [170, 0.55],
  earLeft: [420, 0.4],
  earRight: [420, 0.4],
  tail: [110, 0.5],
  curl: [90, 0.6],
  headX: [200, 0.6],
  headY: [260, 0.6],
  wave: [260, 0.62],
  stand: [330, 0.6],
  crouch: [330, 0.65],
  lookX: [300, 0.8],
  lookY: [300, 0.8],
};
const FAST = new Set<Joint>(["happy", "lid", "mouth"]);
const EXACT = new Set<Joint>(["wiggle", "waveSwing"]);
const JOINTS = Object.keys(REST) as Joint[];
const SUBSTEPS = 4;
const MAX_STEP = 0.05;

export interface MascotState {
  scene: MascotScene;
  time: number;
  clock: number;
  loops: number;
  pose: Pose;
  speed: Partial<Pose>;
}

export const mascotState = (scene: MascotScene): MascotState => ({ scene, time: 0, clock: 0, loops: 0, pose: { ...REST }, speed: {} });

export const playScene = (state: MascotState, scene: MascotScene): MascotState => ({ ...state, scene, time: 0, loops: 0 });

function propsOf(beat: Beat): Props {
  const { ball, trophy, confetti, sleep, question, play, press, jet, run } = beat;
  return { ball, trophy, confetti, sleep, question, play, press, jet, run };
}

export function stepMascot(state: MascotState, seconds: number): MascotState {
  const dt = Math.min(seconds, MAX_STEP);
  const { length, at } = SCENES[state.scene];
  const passed = state.time + dt;
  const over = passed >= length;
  const time = over ? passed - length : passed;
  const beat = at(time);
  const goal: Pose = { ...REST, ...beat };
  const pose = { ...state.pose };
  const speed = { ...state.speed };
  const h = dt / SUBSTEPS;
  for (const joint of JOINTS) {
    const spring = SPRINGS[joint];
    for (let i = 0; i < SUBSTEPS; i += 1) {
      if (spring) {
        const [stiffness, damping] = spring;
        const v = speed[joint] ?? 0;
        const next = v + ((goal[joint] - pose[joint]) * stiffness - 2 * v * damping * Math.sqrt(stiffness)) * h;
        speed[joint] = next;
        pose[joint] += next * h;
      } else if (EXACT.has(joint) || (beat.snap && !FAST.has(joint))) pose[joint] = goal[joint];
      else pose[joint] += (goal[joint] - pose[joint]) * Math.min(1, h * (FAST.has(joint) ? 38 : 30));
    }
  }
  return { ...state, time, clock: state.clock + dt, loops: state.loops + (over ? 1 : 0), pose, speed };
}

export const mascotFrame = (state: MascotState): Frame => ({ ...state.pose, ...propsOf(SCENES[state.scene].at(state.time)) });

export function hasSettled(state: MascotState, loops: number, focused: boolean): boolean {
  const { length, end } = SCENES[state.scene];
  const wanted = focused ? loops : 1;
  return state.loops * length + state.time >= (wanted - 1) * length + end;
}

export function stillFrame(scene: MascotScene): Frame {
  const { still, at } = SCENES[scene];
  const beat = at(still);
  return { ...REST, ...beat };
}

export function artScale(wanted: number, pixelRatio: number): number {
  return Math.max(1, Math.round(wanted * pixelRatio)) / pixelRatio;
}
