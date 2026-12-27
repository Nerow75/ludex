import { useEffect, useState } from "react";
import type { Game } from "../lib/api";
import { knownLogoTone, readLogoTone, titleColor } from "../lib/color";
import { cleanTitle } from "../lib/format";
import { GameClip } from "./GameClip";

interface ArtProps {
  game: Game;
  className?: string;
  /** Extrait vidéo par-dessus l'image quand vrai. Absent : jamais d'extrait à cet endroit. */
  clip?: boolean;
}

/** Visuel large du jeu (library_hero), sinon dégradé teinté par le titre. */
export function Art({ game, className = "", clip }: ArtProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = game.heroUrl && failed !== game.heroUrl;
  return (
    <div className={`art ${className}`} style={{ ["--art-tint" as string]: titleColor(game.title) }} aria-hidden>
      {show && <img key={game.id} src={game.heroUrl!} alt="" draggable={false} onError={() => setFailed(game.heroUrl)} />}
      {clip !== undefined && !game.isTool && <GameClip key={`clip-${game.id}`} gameId={game.id} active={clip} />}
    </div>
  );
}

/** Logo officiel détouré, sinon le titre en typo display. */
export function Logo({ game, className = "" }: { game: Game; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = game.logoUrl && failed !== game.logoUrl;
  const url = game.logoUrl;
  const [, setRead] = useState<string | null>(null);
  const tone = knownLogoTone(url);
  useEffect(() => {
    if (!url || tone) return;
    let alive = true;
    readLogoTone(url).then(() => alive && setRead(url));
    return () => {
      alive = false;
    };
  }, [url, tone]);
  return (
    <div className={`game-logo ${className}`}>
      {show ? (
        <img key={game.id} src={game.logoUrl!} data-tone={tone ?? "unread"} alt={game.title} draggable={false} onError={() => setFailed(game.logoUrl)} />
      ) : (
        <span className="game-logo__text">{cleanTitle(game.title)}</span>
      )}
    </div>
  );
}
