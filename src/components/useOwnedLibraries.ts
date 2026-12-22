import { useCallback, useEffect, useState } from "react";
import {
  epicLibrary,
  gogLibrary,
  localOwned,
  onEpicAccount,
  onGogAccount,
  onGogInstall,
  onLocalOwned,
  onSteamKey,
  steamOwned,
  type Game,
  type GogProgress,
} from "../lib/api";
import { LOCAL_STORES, STORES, type OwnedLibraries, type Store } from "../lib/notInstalled";

const READ: { [S in Store]: (refresh: boolean) => Promise<NonNullable<OwnedLibraries[S]>> } = {
  steam: steamOwned,
  gog: gogLibrary,
  epic: epicLibrary,
  ubisoft: () => localOwned("ubisoft"),
  amazon: () => localOwned("amazon"),
  itch: () => localOwned("itch"),
};

const ALL_BUSY = Object.fromEntries(STORES.map((s) => [s, true])) as Record<Store, boolean>;

export function useOwnedLibraries(games: readonly Game[]) {
  const [libs, setLibs] = useState<OwnedLibraries>({});
  const [errors, setErrors] = useState<Partial<Record<Store, string | null>>>({});
  const [busy, setBusy] = useState(ALL_BUSY);
  const [job, setJob] = useState<GogProgress | null>(null);

  const load = useCallback((store: Store, refresh = false) => {
    setBusy((b) => ({ ...b, [store]: true }));
    return READ[store](refresh)
      .then((lib) => {
        setLibs((l) => ({ ...l, [store]: lib }));
        setErrors((e) => ({ ...e, [store]: "error" in lib ? lib.error : null }));
        if ("job" in lib) setJob(lib.job);
      })
      .catch((e) => setErrors((x) => ({ ...x, [store]: String(e) })))
      .finally(() => setBusy((b) => ({ ...b, [store]: false })));
  }, []);

  const installed = (store: Store) => games.filter((g) => g.platform === store).length;
  const steamCount = installed("steam");
  const gogCount = installed("gog");
  const epicCount = installed("epic");
  useEffect(() => void load("steam"), [load, steamCount]);
  useEffect(() => void load("gog"), [load, gogCount]);
  useEffect(() => void load("epic"), [load, epicCount]);
  useEffect(() => LOCAL_STORES.forEach((s) => void load(s)), [load, games.length]);

  useEffect(() => {
    const offs = [
      onSteamKey(() => load("steam")),
      onGogAccount(() => load("gog")),
      onEpicAccount(() => load("epic")),
      onLocalOwned(() => LOCAL_STORES.forEach((s) => void load(s))),
      onGogInstall(setJob),
    ];
    return () => offs.forEach((off) => void off.then((stop) => stop()).catch(() => {}));
  }, [load]);

  return { libs, errors, busy, job, setJob, load };
}
