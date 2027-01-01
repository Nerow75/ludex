import type { ReactNode } from "react";

/** Une icône par sorte d'objet, dessinée par Ludex : aucune n'est tirée d'un jeu. */
const SHAPES: Record<string, ReactNode> = {
  mask: <path d="M3 3.500c3-1.300 7-1.300 10 0 .4 4.500-1.300 8-5 10-3.700-2-5.400-5.500-5-10ZM5.500 7h1M9.500 7h1" />,
  spool: <path d="M4 2.500h8M4 13.500h8M5.500 2.500v11M10.500 2.500v11M5.500 6.500l5-1.500M5.500 10.500l5-1.500" />,
  silkheart: <path d="M8 13.500C4 10.500 2.500 8.500 2.500 6a2.700 2.700 0 0 1 5.500-.8A2.700 2.700 0 0 1 13.500 6c0 2.500-1.500 4.500-5.500 7.500Z" />,
  crest: <path d="M8 2l5 1.800v4c0 3-2 5-5 6.200-3-1.200-5-3.200-5-6.200v-4L8 2Z" />,
  tool: <path d="M13 3 3 13M13 3l-1.500 4M13 3 9 4.500" />,
  ability: <path d="M9 2 4 9h4l-1 5 5-7H8l1-5Z" />,
  flea: <path d="M8 5.500c2.500 0 4 1.700 4 4s-1.500 3.500-4 3.500-4-1.200-4-3.500 1.500-4 4-4ZM6 5.500 5 3M10 5.500 11 3" />,
  map: <path d="M2.500 4 6 2.800l4 1.400 3.500-1.200v9L10 13.200 6 11.800 2.500 13V4ZM6 2.800v9M10 4.200v9" />,
  bellway: <path d="M8 2.500c2.500 0 3.500 2 3.500 4.500 0 2.200.6 3 1.500 4H3c.9-1 1.500-1.800 1.500-4C4.500 4.500 5.500 2.500 8 2.500ZM7 13.500h2" />,
  relic: <path d="M8 2l5 6-5 6-5-6 5-6Z" />,
  memento: <path d="M8 2.500l1.600 3.600 3.900.4-2.900 2.600.8 3.900L8 11l-3.400 2 .8-3.900-2.900-2.600 3.900-.4L8 2.500Z" />,
  key: <path d="M8 7.500v6M8 10.500h2.500M8 13h2M10.800 5a2.800 2.800 0 1 1-5.600 0 2.800 2.800 0 0 1 5.600 0Z" />,
  locket: <path d="M8 5.800v4.400M5.800 8h4.400M13.300 8A5.300 5.300 0 1 1 2.700 8a5.300 5.300 0 0 1 10.600 0Z" />,
  craftmetal: <path d="M3 11.500 5 6h6l2 5.500H3Z" />,
  found: <path d="M3.500 8.500 6.500 11.500 12.500 5" />,
};

export function MapIcon({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {SHAPES[kind] ?? <circle cx="8" cy="8" r="4" />}
    </svg>
  );
}
