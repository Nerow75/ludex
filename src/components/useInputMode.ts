import { useEffect } from "react";

const NAV_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"]);

export function showKeyHints() {
  document.documentElement.dataset.input = "keys";
}

export function useInputMode() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (NAV_KEYS.has(e.key) && !e.altKey && !(e.target instanceof HTMLSelectElement)) showKeyHints();
    };
    const onPointer = (e: PointerEvent) => {
      if (e.type === "pointerdown" || e.movementX || e.movementY) delete document.documentElement.dataset.input;
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointermove", onPointer, { capture: true, passive: true });
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointermove", onPointer, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}
