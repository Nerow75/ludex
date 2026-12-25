import { useEffect, useState } from "react";
import { playHabits } from "../lib/api";
import type { Habits } from "../lib/freeTime";

export function useHabits(playing: ReadonlySet<string> | boolean): Habits | null {
  const [habits, setHabits] = useState<Habits | null>(null);
  useEffect(() => {
    let alive = true;
    playHabits()
      .then((all) => alive && setHabits(all))
      .catch(() => alive && setHabits({}));
    return () => {
      alive = false;
    };
  }, [playing]);
  return habits;
}
