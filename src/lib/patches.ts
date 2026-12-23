import type { Game } from "./api";

export const PATCH_WAIT_MS = 250;

export type Patches = Map<string, Partial<Game>>;

export function addPatch(patches: Patches, id: string, patch: Partial<Game>): void {
  patches.set(id, { ...patches.get(id), ...patch });
}

export function applyPatches(games: Game[], patches: ReadonlyMap<string, Partial<Game>>): Game[] {
  if (!games.some((g) => patches.has(g.id))) return games;
  return games.map((g) => {
    const patch = patches.get(g.id);
    return patch ? { ...g, ...patch } : g;
  });
}
