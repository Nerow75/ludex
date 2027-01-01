import { MARK_TOKENS, markArt, markPaths, type MarkRect } from "../lib/mark";

/** Icônes au trait : une seule taille (18) et une seule épaisseur (1.5) dans toute l'interface. */
const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const RefreshIcon = () => (
  <svg {...base}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
);
export const DownloadIcon = () => (
  <svg {...base}><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" /></svg>
);
export const SearchIcon = () => (
  <svg {...base}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
);
const markLayer = (rects: readonly MarkRect[]) => markPaths(rects).map(([color, d]) => <path key={color} fill={`var(${MARK_TOKENS[color]})`} d={d} />);

export function LudexMark({ size = 24, asleep = false }: { size?: number; asleep?: boolean }) {
  const { grid, body, eyes, asleep: closed } = markArt(size);
  return (
    <svg className="cat" width={size} height={size} viewBox={`0 0 ${grid} ${grid}`} shapeRendering="crispEdges" aria-hidden>
      {markLayer(body)}
      <g className="cat__eyes">{markLayer(asleep ? closed : eyes)}</g>
    </svg>
  );
}

export const MoreIcon = () => (
  <svg {...base} strokeWidth={2.5}><path d="M6 12h.01M12 12h.01M18 12h.01" /></svg>
);

/** Triangle plein : un glyphe, pas une icône au trait. */
export const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M4 2.5v11l9-5.5z" /></svg>
);
/** Écran avec une flèche : raccourci sur le Bureau. */
export const ShortcutIcon = () => (
  <svg {...base}><path d="M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4zM9 20h6M12 16v4M10 12l4-4M10.5 8H14v3.5" /></svg>
);
export const FolderIcon = () => (
  <svg {...base}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></svg>
);
const STAR = "m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7.9-5.6-4-3.9 5.6-.8z";
/** `badge` : version 16px pour la pastille posée sur les jaquettes. */
export const StarIcon = ({ filled = false, badge = false }: { filled?: boolean; badge?: boolean }) => (
  <svg {...base} {...(badge && { width: 16, height: 16 })} fill={filled ? "currentColor" : "none"}><path d={STAR} /></svg>
);
export const EyeOffIcon = () => (
  <svg {...base}>
    <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.6 9.6 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.7M6.2 6.6C4.3 7.9 3 9.8 2.5 12c1 2.5 4.5 7 9.5 7 1.6 0 3-.4 4.3-1.1" />
  </svg>
);
/** Bulle avec un point d'exclamation : signaler un problème. */
export const ReportIcon = () => (
  <svg {...base}><path d="M5.5 4.5h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.5H12L7.5 20v-3.5h-2A1.5 1.5 0 0 1 4 15V6a1.5 1.5 0 0 1 1.5-1.5zM12 7.5v3.5M12 13.5v.01" /></svg>
);
export const PlusIcon = () => (
  <svg {...base}><path d="M12 5v14M5 12h14" /></svg>
);
/** Fichier exécutable : « Changer l'exécutable ». */
export const FileIcon = () => (
  <svg {...base}><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z" /><path d="M14 3v4h4M10 12l-2 2 2 2M14 12l2 2-2 2" /></svg>
);
/** Coupe : succès et vitrine. */
export const TrophyIcon = () => (
  <svg {...base}><path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H5.5A1.5 1.5 0 0 0 4 7.5 3.5 3.5 0 0 0 7.5 11H8.3M16 6h2.5A1.5 1.5 0 0 1 20 7.5a3.5 3.5 0 0 1-3.5 3.5h-.8M12 14v3M8.5 20h7M10 17h4l.5 3h-5z" /></svg>
);
export const PencilIcon = () => (
  <svg {...base}><path d="M15.5 5.5l3 3M4 20l1-4L16.2 4.8a2.1 2.1 0 0 1 3 3L8 19z" /></svg>
);
export const TrashIcon = () => (
  <svg {...base}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /></svg>
);
export const CheckCircleIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.2 2.5 2.5 4.6-5" />
  </svg>
);
export const MinusIcon = () => (
  <svg {...base} width={14} height={14} strokeWidth={2}><path d="M6 12h12" /></svg>
);
export const CloseIcon = () => (
  <svg {...base}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
/* Barre latérale : une icône par section, et le bouton qui la replie. */
export const HomeIcon = () => (
  <svg {...base}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></svg>
);
/** Mode canapé : un écran de télévision sur son pied. */
export const FriendsIcon = () => (
  <svg {...base}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.1.8 3.5 2.7 3.5 5.4" /></svg>
);
export const TvIcon = () => (
  <svg {...base}><rect x="3.5" y="5" width="17" height="11.5" rx="2" /><path d="M9 20h6M12 16.5V20" /></svg>
);
export const GridIcon = () => (
  <svg {...base}><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></svg>
);
export const GridSmallIcon = () => (
  <svg {...base}><path d="M5 5h2v2H5zM11 5h2v2h-2zM17 5h2v2h-2zM5 11h2v2H5zM11 11h2v2h-2zM17 11h2v2h-2zM5 17h2v2H5zM11 17h2v2h-2zM17 17h2v2h-2z" /></svg>
);
export const GridLargeIcon = () => (
  <svg {...base}><rect x="4" y="4.5" width="16" height="15" rx="2" /></svg>
);
export const SortWayIcon = ({ up }: { up: boolean }) => (
  <svg {...base}><path d={up ? "M7 20V5M3.5 8.5L7 5l3.5 3.5" : "M7 4v15M3.5 15.5L7 19l3.5-3.5"} /><path d={up ? "M14 8h2M14 12h4M14 16h6" : "M14 8h6M14 12h4M14 16h2"} /></svg>
);
export const ListIcon = () => (
  <svg {...base}><path d="M9 6.5h11M9 12h11M9 17.5h11" /><rect x="4" y="5" width="3" height="3" rx="1" /><rect x="4" y="10.5" width="3" height="3" rx="1" /><rect x="4" y="16" width="3" height="3" rx="1" /></svg>
);
export const DriveIcon = () => (
  <svg {...base}><path d="M4 14.5 6.3 6.2A1.5 1.5 0 0 1 7.7 5h8.6a1.5 1.5 0 0 1 1.4 1.2L20 14.5" /><rect x="4" y="14.5" width="16" height="5" rx="1.5" /><path d="M16.5 17h.01" /></svg>
);
export const ClockIcon = () => (
  <svg {...base}><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></svg>
);
export const CompassIcon = () => (
  <svg {...base}><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></svg>
);
export const ChartIcon = () => (
  <svg {...base}><path d="M4.5 19.5h15M7.5 16v-4M12 16V8M16.5 16v-6" /></svg>
);
export const ChevronLeftIcon = () => (
  <svg {...base}><path d="m15 5-7 7 7 7" /></svg>
);
export const ChevronRightIcon = () => (
  <svg {...base}><path d="m9 5 7 7-7 7" /></svg>
);
export const StorageIcon = () => (
  <svg {...base}><ellipse cx="12" cy="6" rx="7" ry="2.5" /><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></svg>
);
/** Cœur : la liste de souhaits. */
export const HeartIcon = () => (
  <svg {...base}><path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z" /></svg>
);
/** Trois colonnes : la section « Progression ». */
export const BoardIcon = () => (
  <svg {...base}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.2 4.5v15M14.8 4.5v15" /></svg>
);
/** Pile de cartes : une collection perso. */
export const StackIcon = () => (
  <svg {...base}><path d="m12 4 8.5 4.5L12 13 3.5 8.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></svg>
);
/** Étincelles : une collection automatique. */
export const SparkIcon = () => (
  <svg {...base}><path d="m10.5 5 1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1L3.5 12l5.1-1.9zM18.5 3.5v4M16.5 5.5h4M18.5 16.5v4M16.5 18.5h4" /></svg>
);
export const NoteIcon = () => (
  <svg {...base}><path d="M5 4.5h14v10.5L14.5 19.5H5z" /><path d="M14.5 19.5V15H19M8.5 9h7M8.5 12.5h4" /></svg>
);
export const SidebarIcon = () => (
  <svg {...base}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15" /></svg>
);
export const TagIcon = () => (
  <svg {...base}><path d="M3.5 4.5a1 1 0 0 1 1-1h7.1a1 1 0 0 1 .7.3l8 8a1 1 0 0 1 0 1.4l-7.1 7.1a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1-.3-.7z" /><circle cx="8" cy="8" r="1.5" /></svg>
);
export const GamepadIcon = () => (
  <svg {...base}>
    <path d="M7 9h4M9 7v4M15.5 9.5h.01M17.5 11.5h.01" />
    <path d="M6.5 5h11A4.5 4.5 0 0 1 22 9.5l-.6 6.2a2.6 2.6 0 0 1-4.6 1.4L15 15H9l-1.8 2.1a2.6 2.6 0 0 1-4.6-1.4L2 9.5A4.5 4.5 0 0 1 6.5 5z" />
  </svg>
);
/** Capture d'écran : une image avec un paysage. */
export const ImageIcon = () => (
  <svg {...base}><rect x="3" y="4.5" width="18" height="15" rx="1.5" /><path d="m3 16 5-5 4 4 3-3 6 6" /><circle cx="15.5" cy="9" r="1.5" /></svg>
);
/** Retour à l'origine : une flèche qui revient en arrière. */
export const UndoIcon = () => (
  <svg {...base}><path d="M9 14 4.5 9.5 9 5" /><path d="M4.5 9.5h10a5 5 0 0 1 0 10H11" /></svg>
);
/** Sauvegardes : une disquette. */
export const GiftIcon = () => (
  <svg {...base}><path d="M4.5 11.5h15v8.5h-15zM3.5 7.5h17v4h-17zM12 7.5V20M12 7.5c-1.5-4-6-4-6-1.5 0 1.5 3 1.5 6 1.5zM12 7.5c1.5-4 6-4 6-1.5 0 1.5-3 1.5-6 1.5z" /></svg>
);
export const SaveIcon = () => (
  <svg {...base}>
    <path d="M5.5 4.5h10l3 3v11a1 1 0 0 1-1 1h-12a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z" />
    <path d="M8.5 4.5v4h6v-4M8.5 19.5v-6h7v6" />
  </svg>
);
export const JournalIcon = () => (
  <svg {...base}><rect x="4.5" y="5.5" width="15" height="14" rx="2" /><path d="M4.5 10h15M9 3.5v4M15 3.5v4" /></svg>
);

/** Coche : entrée choisie d'un menu (statut, collection). */
export const CheckIcon = () => (
  <svg {...base}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
/** Réglages : trois curseurs. */
export const SlidersIcon = () => (
  <svg {...base}><path d="M4 7h9m4 0h3M4 17h3m4 0h9M4 12h3m4 0h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /><circle cx="9" cy="12" r="2" /></svg>
);
/** Lien qui s'ouvre hors de Ludex (navigateur, client Steam). */
export const ExternalIcon = () => (
  <svg {...base}><path d="M14 5h5v5M19 5l-8 8M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10" /></svg>
);
/** Déplacer un jeu vers un autre disque : un disque et une flèche. */
export const MoveIcon = () => (
  <svg {...base}><path d="M4 15h16v4.5H4zM17 17.25h.01M5 9.5h11m-3.5-3.5L16 9.5 12.5 13" /></svg>
);
export const PaletteIcon = () => (
  <svg {...base}><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.7 0-.8.7-1.4 1.6-1.4h2.1a4 4 0 0 0 4-4C20.5 6.7 16.7 3.5 12 3.5zM7.5 12v.01M9.5 8v.01M14.5 8v.01" /></svg>
);
export const AccessibilityIcon = () => (
  <svg {...base}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v.01M8 10.3l4 .8 4-.8M12 11.1v2.7l-2 3.2M12 13.8l2 3.2" /></svg>
);
export const UserIcon = () => (
  <svg {...base}><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c.8-3.7 3.8-5.7 7.5-5.7s6.7 2 7.5 5.7" /></svg>
);
export const BellIcon = () => (
  <svg {...base}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4" /></svg>
);
export const InfoIcon = () => (
  <svg {...base}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.01" /></svg>
);
