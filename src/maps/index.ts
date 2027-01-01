import supraland from "./813630.webp";
import hogwarts from "./990080.webp";
import silksong from "./1030300.webp";

/** Images des cartes, par appid Steam. Leurs droits : `README.md` de ce dossier. */
export const MAP_IMAGES: Partial<Record<number, string>> = {
  813630: supraland,
  990080: hogwarts,
  1030300: silksong,
};

/** Cartes faites de traits fins : elles sont éclaircies quand on les voit de loin. */
export const THIN_LINES: ReadonlySet<number> = new Set([1030300]);
