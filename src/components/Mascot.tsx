import { useEffect, useRef } from "react";
import { reducedMotion } from "../lib/accessibility";
import { artScale, hasSettled, mascotFrame, mascotState, playScene, stepMascot, stillFrame, type MascotScene } from "../lib/mascot";
import { ART_HEIGHT, ART_WIDTH, mascotPalette, MascotPainter } from "./mascotCanvas";

const FRAME_SECONDS = 1 / 32;
const LOOK = ["data-theme", "data-motion", "style"];

interface Props {
  scene: MascotScene;
  loops?: number;
  next?: MascotScene;
  scale?: number;
  hover?: MascotScene;
}

export function Mascot({ scene, loops = 1, next, scale = 2, hover }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const screen = canvas?.getContext("2d");
    if (!canvas || !screen) return;
    const painter = new MascotPainter(mascotPalette());
    let state = mascotState(scene);
    let queue = next ? [next] : [];
    let wanted = loops;
    let last = 0;
    let frame = 0;

    const paint = () => {
      const still = reducedMotion();
      const pose = still ? stillFrame(scene) : mascotFrame(state);
      painter.draw(pose, still ? 0 : state.clock);
      screen.setTransform(pose.run === undefined ? 1 : -1, 0, 0, 1, pose.run === undefined ? 0 : canvas.width, 0);
      screen.clearRect(0, 0, canvas.width, canvas.height);
      screen.imageSmoothingEnabled = false;
      screen.drawImage(painter.canvas, 0, 0, canvas.width, canvas.height);
    };
    const fit = () => {
      const size = artScale(scale, window.devicePixelRatio);
      canvas.width = Math.round(ART_WIDTH * size * window.devicePixelRatio);
      canvas.height = Math.round(ART_HEIGHT * size * window.devicePixelRatio);
      canvas.style.width = `${ART_WIDTH * size}px`;
      canvas.style.height = `${ART_HEIGHT * size}px`;
      paint();
    };
    const tick = (now: number) => {
      frame = 0;
      const elapsed = (now - last) / 1000;
      if (elapsed >= FRAME_SECONDS) {
        last = now;
        state = stepMascot(state, elapsed);
        if (hasSettled(state, queue.length > 0 ? 1 : wanted, document.hasFocus())) {
          const following = queue.shift();
          if (!following || !document.hasFocus()) return paint();
          state = playScene(state, following);
        }
        paint();
      }
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (frame || reducedMotion()) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const greet = () => {
      if (!hover || reducedMotion() || (frame && state.scene === hover)) return;
      state = playScene(state, hover);
      queue = hover === scene ? [] : [scene];
      wanted = 1;
      start();
    };
    const watcher = new MutationObserver(() => {
      painter.recolor(mascotPalette());
      if (reducedMotion()) stop();
      paint();
    });

    watcher.observe(document.documentElement, { attributes: true, attributeFilter: LOOK });
    window.addEventListener("resize", fit);
    canvas.addEventListener("pointerenter", greet);
    fit();
    start();
    return () => {
      stop();
      watcher.disconnect();
      window.removeEventListener("resize", fit);
      canvas.removeEventListener("pointerenter", greet);
    };
  }, [scene, loops, next, scale, hover]);

  return <canvas ref={ref} className="mascot" aria-hidden />;
}
