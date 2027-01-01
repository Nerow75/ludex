/** Images des cartes : `<appid>.webp`, ou `<appid>/<plan>.webp` pour un jeu à plusieurs cartes. Leurs droits : `README.md` de ce dossier. */
const FILES = import.meta.glob<string>(["./*.webp", "./*/*.webp"], { eager: true, query: "?url&no-inline", import: "default" });

export const mapImage = (appid: number, plan: string): string | undefined => FILES[`./${appid}/${plan}.webp`] ?? FILES[`./${appid}.webp`];

/** Cartes faites de traits fins : elles sont éclaircies quand on les voit de loin. */
export const THIN_LINES: ReadonlySet<number> = new Set([1030300]);
