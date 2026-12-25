import { useEffect, useState } from "react";
import { gameScreen, restoreScreen, setGameScreen, type ScreenChoices, type ScreenPrefs } from "../lib/api";

export function useGameScreen(id: string, playing: boolean) {
  const [choices, setChoices] = useState<ScreenChoices | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    gameScreen(id)
      .then((c) => alive && setChoices(c))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [id, playing]);

  const run = (task: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    task()
      .catch((e) => setError(String(e)))
      .then(() => gameScreen(id))
      .then(setChoices)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  return {
    choices,
    busy,
    error,
    change: (next: ScreenPrefs) => run(() => setGameScreen(id, next)),
    restore: () => run(restoreScreen),
  };
}
