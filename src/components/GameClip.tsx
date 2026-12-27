// Extrait vidéo d'un jeu, posé par-dessus son image de fond (`Art`). Demandé à Rust après un court
// arrêt sur le jeu, joué sans son quelques passages, puis l'image fixe revient. En pause dès qu'un
// autre extrait passe devant, qu'une partie tourne, que l'écran de lancement est affiché ou que Ludex
// n'a plus le focus (donc aussi caché ou réduit). Jamais de vidéo quand les animations sont réduites.
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../lib/accessibility";
import { gameClip, onSettingsChanged } from "../lib/api";
import { CLIP_DELAY, CLIP_PLAYS, clipStage } from "../lib/clips";

/** Ce qui change sur `<html>` et compte ici : focus de la fenêtre, animations, écran de lancement. */
const WATCHED = ["data-away", "data-motion", "class"];

const pageReady = () => document.hasFocus() && !document.hidden && !reducedMotion() && !document.documentElement.classList.contains("has-launch");

/** Vrai quand c'est à cet extrait de jouer. */
function useClipTurn(active: boolean): boolean {
  const [layer] = useState(() => ({}));
  const [turn, setTurn] = useState(false);
  useEffect(() => {
    if (!active) return;
    const update = () => setTurn(clipStage.isTurn(layer) && pageReady());
    const off = clipStage.subscribe(update);
    const watcher = new MutationObserver(update);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: WATCHED });
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    const leave = clipStage.enter(layer);
    return () => {
      off();
      watcher.disconnect();
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      leave();
      setTurn(false);
    };
  }, [active, layer]);
  return turn;
}

export function GameClip({ gameId, active }: { gameId: string; active: boolean }) {
  const turn = useClipTurn(active);
  const video = useRef<HTMLVideoElement>(null);
  const plays = useRef(0);
  const [url, setUrl] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [off, setOff] = useState(false);
  const over = done || off;
  const shown = active && started && !over;

  useEffect(() => {
    if (!turn || url || over) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      gameClip(gameId)
        .then((found) => alive && setUrl(found))
        .catch(() => {}); // sans extrait, l'image fixe reste
    }, CLIP_DELAY);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [turn, url, over, gameId]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (turn && !over) el.play().catch(() => {}); // lecture refusée ou coupée : l'image fixe reste
    else el.pause();
  }, [turn, url, over]);

  const forget = () => {
    setUrl(null);
    setStarted(false);
    plays.current = 0;
  };

  // Tuile quittée : un prochain passage rejoue l'extrait depuis le début.
  useEffect(() => {
    if (active) return;
    setDone(false);
    if (!started) forget();
  }, [active, started]);

  // Réglage coupé pendant la lecture : retour à l'image fixe. Remis : l'extrait peut revenir.
  useEffect(() => {
    const listening = onSettingsChanged((s) => setOff(!s.videoClips));
    return () => void listening.then((stop) => stop()).catch(() => {});
  }, []);

  if (!url) return null;
  return (
    <video
      ref={video}
      className={`art__clip${shown ? " is-on" : ""}`}
      src={url}
      muted
      loop
      playsInline
      disablePictureInPicture
      tabIndex={-1}
      onPlaying={() => setStarted(true)}
      // Un retour au début termine un passage.
      onSeeked={() => ++plays.current >= CLIP_PLAYS && setDone(true)}
      onError={() => {
        forget();
        setDone(true);
      }}
      onTransitionEnd={() => !shown && forget()}
    />
  );
}
