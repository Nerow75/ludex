// Tour de rôle des extraits vidéo : plusieurs endroits peuvent en montrer un (bannière « Ce soir »,
// tuile survolée, fiche, mode canapé), un seul joue à la fois. Le dernier arrivé passe devant ;
// quand il part, celui d'avant reprend. Pendant une partie, plus aucun ne joue.

/** Temps d'arrêt sur un jeu avant de demander son extrait. */
export const CLIP_DELAY = 450;
/** Passages d'un extrait avant le retour à l'image fixe : rien ne tourne sans fin derrière l'interface. */
export const CLIP_PLAYS = 6;

export interface ClipStage {
  /** Prend le tour. Rend la fonction qui le laisse. */
  enter: (layer: object) => () => void;
  hold: (held: boolean) => void;
  isTurn: (layer: object) => boolean;
  subscribe: (changed: () => void) => () => void;
}

export function createClipStage(): ClipStage {
  let layers: object[] = [];
  let held = false;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((l) => l());
  return {
    enter(layer) {
      layers = [...layers.filter((l) => l !== layer), layer];
      tell();
      return () => {
        layers = layers.filter((l) => l !== layer);
        tell();
      };
    },
    hold(value) {
      if (value === held) return;
      held = value;
      tell();
    },
    isTurn: (layer) => !held && layers[layers.length - 1] === layer,
    subscribe(changed) {
      listeners.add(changed);
      return () => void listeners.delete(changed);
    },
  };
}

export const clipStage = createClipStage();
