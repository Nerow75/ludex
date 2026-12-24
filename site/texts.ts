import type { Lang } from "../src/lib/i18n";
import { GAMES } from "./games";
import { NEXT_VERSION, RELEASE } from "./links";

export type SiteLang = Extract<Lang, "fr" | "en">;

export interface Item {
  title: string;
  text: string;
}

export interface Screen {
  id: string;
  name: string;
  alt: string;
  items: Item[];
}

const fr = {
  title: "Ludex, tous tes jeux PC dans une seule bibliothèque",
  description: "Ludex trouve les jeux installés sur ton PC Windows, quel que soit leur launcher, et les lance depuis une seule interface. Gratuit, sans compte, code public.",
  skip: "Aller au contenu",
  nav: { label: "Sections de la page", features: "Fonctions", couch: "Canapé", themes: "Thèmes", privacy: "Confidentialité", faq: "Questions" },
  otherLang: "English",
  download: "Télécharger pour Windows",
  downloadShort: "Télécharger",
  pending: "Cette page présente la {next}, qui arrive bientôt. Le bouton télécharge la {version}, la dernière version sortie : elle n'a pas encore tout ce que tu vois ici.",
  source: "Voir le code",
  sendLink: "Envoyer le lien à ton PC",
  hero: {
    title: "Tous tes jeux PC dans une seule bibliothèque",
    text: "Ludex trouve les jeux installés sur ton PC, quel que soit leur launcher, et les lance d'un clic ou d'un bouton de manette.",
    note: "Ludex {version}, {size}, pour Windows 10 et 11 en 64 bits. Gratuit, sans compte.",
    shelf: "Une étagère où sont rangés des jeux venus de Steam, Epic Games, GOG, Ubisoft, EA, Xbox, Rockstar et Battle.net, avec le chat de Ludex assis au milieu",
  },
  tour: {
    title: "Ouvre Ludex, tout est rangé",
    text: "Cinq écrans de l'appli, avec une bibliothèque d'exemple.",
    legend: "Écran à montrer",
    screens: [
      {
        id: "pour-toi",
        name: "Pour toi",
        alt: "Accueil de Ludex : bannière « Ce soir » avec Terraria, parties à reprendre et idées par ambiance",
        items: [
          { title: "Le jeu de ce soir", text: "Une proposition tirée de ce que tu joues, avec ton temps et ta dernière partie." },
          { title: "À reprendre", text: "Tes dernières parties, à relancer d'un clic." },
          { title: "Selon l'envie", text: "Des idées par ambiance : posé, intense, histoire ou entre amis." },
        ],
      },
      {
        id: "bibliotheque",
        name: "Tous les jeux",
        alt: "Tous les jeux en grille : jaquettes, avancement des succès et filtres par launcher",
        items: [
          { title: "Une carte par jeu", text: "Présent sur deux launchers, un jeu n'apparaît qu'une fois. Tu choisis la version à lancer." },
          { title: "Des filtres utiles", text: "Par launcher, genre, tag et ambiance, en grille ou en liste." },
          { title: "Des collections", text: "Faites à la main, ou tenues à jour toutes seules." },
        ],
      },
      {
        id: "fiche",
        name: "Fiche d'un jeu",
        alt: "Fiche de Hades : temps de jeu, succès, durée de vie, taille et tags",
        items: [
          { title: "Temps de jeu", text: "Mesuré aussi pour Epic, Ubisoft, Riot ou Xbox, tant que Ludex est ouvert." },
          { title: "Succès", text: "Ceux de Steam et de GOG, avec des conseils pour atteindre les 100 %." },
          { title: "Configuration", text: "Ce que le jeu demande, comparé à ce que ton PC a vraiment." },
        ],
      },
      {
        id: "statistiques",
        name: "Statistiques",
        alt: "Statistiques : heures et succès par mois, jeux les plus joués, temps par launcher",
        items: [
          { title: "Mois par mois", text: "Tes heures, tes jeux les plus joués et ta plus longue série de jours." },
          { title: "Des récaps", text: "La semaine, le mois et l'année, avec un journal de tes parties." },
          { title: "La rétro", text: "Ton année de jeu en quelques pages, à enregistrer en images." },
        ],
      },
      {
        id: "vitrine",
        name: "Vitrine",
        alt: "Vitrine : succès les plus rares, jeux presque finis et jeux à 100 %",
        items: [
          { title: "Les plus rares", text: "Tes succès que peu de joueurs ont débloqués." },
          { title: "Presque finis", text: "Les jeux auxquels il ne manque que quelques succès." },
          { title: "Terminés", text: "Tous tes 100 %, avec leur date." },
        ],
      },
    ],
  },
  launchers: {
    title: "Il connaît déjà tes launchers",
    text: "Ludex lit ce qu'ils ont enregistré sur ton disque, sans rien y changer.",
    items: [
      { title: "Émulateurs et consoles", text: "Plus de 80 émulateurs et plus de 80 consoles et ordinateurs reconnus. Jaquette, genre et description sont ajoutés quand ils existent." },
      { title: "Jeux sans launcher", text: "Choisis tes dossiers, ou glisse un jeu dans la fenêtre. Les versions d'un même jeu restent ensemble." },
      { title: "Jeux pas installés", text: "Ceux que tu possèdes sur Steam, GOG, Epic Games, Ubisoft, Amazon Games et itch.io, sans les avoir sur ce PC." },
    ] as Item[],
  },
  search: {
    title: "Tape de travers, il comprend",
    text: "C'est la vraie recherche de Ludex, sur les {count} jeux d'une bibliothèque d'exemple. Dans l'appli, Alt+Espace l'ouvre de n'importe où, même quand Ludex est en arrière-plan.",
    label: "Chercher un jeu dans la bibliothèque d'exemple",
    placeholder: "Un jeu, un studio",
    tries: "Essaie :",
    none: "Aucun jeu d'exemple ne ressemble à ça.",
    found: "Résultats :",
  },
  couch: {
    title: "Branche une manette, installe-toi",
    text: "Le mode canapé passe Ludex en plein écran pour la TV. Tout se fait à la manette, recherche et filtres compris.",
    hint: "Essaie ici : touche un jeu, ou prends les flèches du clavier ou ta manette.",
    pad: "Manette reconnue. À toi.",
    row: "Reprendre",
    play: "Jouer",
    started: "Dans Ludex, {game} démarrerait maintenant.",
  },
  share: {
    title: "Ton année de jeu, en images",
    text: "Ludex en tire une rétro de quelques pages, et une image pour chaque jeu que tu notes. Rien n'est publié : tu les enregistres, et tu les partages si tu veux.",
    cards: [
      { id: "cover", alt: "Première page de la rétro 2026, les chiffres remplis de jaquettes" },
      { id: "time", alt: "Temps de jeu en 2026, avec un trait par jour joué" },
      { id: "game", alt: "Jeu de l'année : Hades" },
      { id: "longest", alt: "Plus longue session de l'année, sur Baldur's Gate 3" },
      { id: "avis", alt: "Avis sur Stray, avec une note par critère et un texte court" },
    ],
  },
  more: {
    title: "Ludex fait aussi ça",
    items: [
      { title: "Copie tes sauvegardes", text: "À la fin de chaque partie, émulateurs compris, quand Ludex connaît leur dossier." },
      { title: "Prend tes images", text: "Jaquette, fond et logo de chaque jeu, à choisir, coller ou glisser, puis à recadrer." },
      { title: "Garde ton avis", text: "Une note par critère, un texte court et une image prête à partager." },
      { title: "Guette les bons plans", text: "Jeux offerts par Epic, Steam et d'autres boutiques, liste de souhaits et fin des promos." },
      { title: "Fait de la place", text: "La taille de chaque jeu, sa désinstallation, ou son déplacement vers un autre disque." },
      { title: "Compare entre amis", text: "Par un fichier que vous vous envoyez, sans compte. Un profil en ligne existe aussi, sur invitation." },
      { title: "Parle à Discord", text: "Tes amis voient le jeu en cours et sa jaquette. Coupé par défaut." },
      { title: "S'adapte à toi", text: "Taille du texte, animations réduites, contraste élevé, et tout au clavier." },
      { title: "Reprend Playnite", text: "Ton temps de jeu, tes statuts et tes favoris, importés en une fois." },
    ] as Item[],
  },
  themes: {
    title: "Choisis un thème, la page suit",
    text: "Ce sont ceux de Ludex, avec leurs vraies couleurs, leurs coins et leurs polices. L'appli en a dix-sept en comptant celui qui suit Windows, et tu peux créer les tiens.",
    legend: "Thème de la page",
    alt: "La bibliothèque de Ludex dans le thème choisi",
  },
  privacy: {
    title: "Ta bibliothèque reste chez toi",
    text: "Aucun compte obligatoire, aucune télémétrie, aucun rapport de plantage envoyé. Les fichiers de tes launchers sont lus, jamais modifiés.",
    home: "Reste sur ton PC",
    homeItems: ["La liste de tes jeux et de tes dossiers", "Ton temps de jeu et l'historique de tes parties", "Tes notes, avis, favoris et collections", "Les copies de tes sauvegardes"],
    away: "Part sur Internet",
    awayItems: [
      { title: "Steam", text: "reçoit des titres et des numéros de jeux, pour les images, les fiches et les prix." },
      { title: "HowLongToBeat", text: "reçoit un titre, pour la durée de vie." },
      { title: "Wikidata et Wikipédia", text: "reçoivent le titre d'un jeu d'émulateur, pour sa description." },
      { title: "GitHub", text: "ne reçoit rien sur toi. Ludex y cherche ses mises à jour." },
    ] as Item[],
    note: "D'autres services s'ajoutent selon ce que tu actives. Chacun voit ton adresse IP, comme pour toute connexion.",
    link: "Lire la liste complète",
  },
  install: {
    title: "Windows va t'avertir, c'est normal",
    text: "L'installeur de Ludex n'est pas signé : un certificat se paie, et Ludex n'en a pas. Windows ne connaît donc pas l'éditeur et peut bloquer le premier lancement. Le code est public, tu peux vérifier ce que fait l'appli.",
    steps: [
      { title: "Télécharge l'installeur", text: "Un seul fichier de {size}. Pas besoin de droits administrateur." },
      { title: "Ouvre-le", text: "Si l'écran bleu apparaît, clique sur « Informations complémentaires », puis sur « Exécuter quand même »." },
      { title: "Donne ton accord", text: "Au premier lancement, Ludex te le demande avant de chercher tes jeux." },
    ] as Item[],
    figure: "Le message de Windows, en schéma",
    dialog: {
      title: "Windows a protégé votre ordinateur",
      text: "Microsoft Defender SmartScreen a empêché le démarrage d'une application non reconnue.",
      more: "Informations complémentaires",
      run: "Exécuter quand même",
      dont: "Ne pas exécuter",
      first: "Clique d'abord ici",
      then: "Puis ici",
    },
  },
  faq: {
    title: "Avant de télécharger",
    items: [
      { title: "Est-ce que Ludex remplace Steam ou Epic ?", text: "Non. Il réunit tes jeux et demande au bon launcher de les démarrer. Garde donc tes launchers installés." },
      { title: "Je viens de Playnite, je perds tout ?", text: "Non. Ludex reprend ton temps de jeu, tes statuts et tes favoris." },
      { title: "Ça marche sur Mac ou Linux ?", text: "Non, seulement sur Windows 10 et 11 en 64 bits." },
      { title: "Comment se fait la mise à jour ?", text: "Ludex te prévient quand une version sort et vérifie sa signature. Rien ne s'installe sans ton clic." },
      { title: "Dans quelles langues ?", text: "En français, en anglais et dans dix-huit autres langues traduites par une IA, donc avec des erreurs possibles." },
      { title: "C'est vraiment gratuit ?", text: "Oui. Le code est public sous licence GPL-3.0 : chacun peut le lire, le vérifier et le modifier." },
    ] as Item[],
  },
  end: { title: "Tes jeux t'attendent", notes: "Les nouveautés de la {version}" },
  footer: {
    label: "Liens de bas de page",
    releases: "Toutes les versions",
    issues: "Signaler un problème",
    privacy: "Confidentialité",
    licence: "Licence GPL-3.0",
    support: "Faire un don",
    online: "Espace en ligne, éditeur et contact",
    captures: "Les captures et les démonstrations montrent une bibliothèque d'exemple : temps de jeu et succès sont inventés. Les images des jeux appartiennent à leurs éditeurs.",
    marks: "Ludex est un projet indépendant, sans lien avec les launchers et services cités. Leurs noms et logos appartiennent à leurs propriétaires et servent seulement à dire d'où vient chaque jeu.",
  },
};

export type SiteTexts = typeof fr;

const en: SiteTexts = {
  title: "Ludex, all your PC games in one library",
  description: "Ludex finds the games installed on your Windows PC, whatever their launcher, and starts them from a single place. Free, no account, public code.",
  skip: "Skip to content",
  nav: { label: "Page sections", features: "Features", couch: "Couch", themes: "Themes", privacy: "Privacy", faq: "Questions" },
  otherLang: "Français",
  download: "Download for Windows",
  downloadShort: "Download",
  pending: "This page shows version {next}, which is coming soon. The button downloads {version}, the latest release: it doesn't have everything you see here yet.",
  source: "See the code",
  sendLink: "Send the link to your PC",
  hero: {
    title: "All your PC games in one library",
    text: "Ludex finds the games installed on your PC, whatever their launcher, and starts them with one click or one controller button.",
    note: "Ludex {version}, {size}, for 64-bit Windows 10 and 11. Free, no account.",
    shelf: "A shelf holding games from Steam, Epic Games, GOG, Ubisoft, EA, Xbox, Rockstar and Battle.net, with the Ludex cat sitting in the middle",
  },
  tour: {
    title: "Open Ludex, everything is in its place",
    text: "Five screens from the app, with an example library.",
    legend: "Screen to show",
    screens: [
      {
        id: "pour-toi",
        name: "For you",
        alt: "Ludex home: \"Tonight\" banner with Terraria, games to jump back into and ideas by mood",
        items: [
          { title: "Tonight's game", text: "A pick drawn from what you play, with your playtime and last session." },
          { title: "Jump back in", text: "Your latest games, one click away." },
          { title: "Whatever the mood", text: "Ideas for a calm, intense, story or friends kind of evening." },
        ],
      },
      {
        id: "bibliotheque",
        name: "All games",
        alt: "All games in a grid: covers, achievement progress and launcher filters",
        items: [
          { title: "One card per game", text: "A game found on two launchers shows up once. You choose which version to start." },
          { title: "Filters that help", text: "By launcher, genre, tag and mood, as a grid or a list." },
          { title: "Collections", text: "Made by hand, or kept up to date on their own." },
        ],
      },
      {
        id: "fiche",
        name: "Game page",
        alt: "Hades game page: playtime, achievements, time to beat, size and tags",
        items: [
          { title: "Playtime", text: "Measured for Epic, Ubisoft, Riot or Xbox too, as long as Ludex is open." },
          { title: "Achievements", text: "The ones from Steam and GOG, with advice for reaching 100%." },
          { title: "Requirements", text: "What the game asks for, compared with what your PC really has." },
        ],
      },
      {
        id: "statistiques",
        name: "Statistics",
        alt: "Statistics: hours and achievements per month, most played games, time per launcher",
        items: [
          { title: "Month by month", text: "Your hours, your most played games and your longest streak of days." },
          { title: "Recaps", text: "The week, the month and the year, with a journal of your sessions." },
          { title: "Year in review", text: "Your gaming year in a few pages, to save as images." },
        ],
      },
      {
        id: "vitrine",
        name: "Showcase",
        alt: "Showcase: rarest achievements, almost finished games and games at 100%",
        items: [
          { title: "The rarest", text: "Your achievements that few players have unlocked." },
          { title: "Almost there", text: "Games that are only a few achievements short." },
          { title: "Completed", text: "All your 100% games, with their date." },
        ],
      },
    ],
  },
  launchers: {
    title: "It already knows your launchers",
    text: "Ludex reads what they keep on your disk and changes nothing there.",
    items: [
      { title: "Emulators and consoles", text: "Over 80 emulators and over 80 consoles and computers recognized. Cover, genre and description are added when they exist." },
      { title: "Games without a launcher", text: "Pick your folders, or drop a game into the window. Versions of the same game stay together." },
      { title: "Games not installed", text: "The ones you own on Steam, GOG, Epic Games, Ubisoft, Amazon Games and itch.io but don't have on this PC." },
    ],
  },
  search: {
    title: "Type it wrong, it still gets it",
    text: "This is the real Ludex search, running on the {count} games of an example library. In the app, Alt+Space opens it from anywhere, even with Ludex in the background.",
    label: "Search the example library for a game",
    placeholder: "A game, a studio",
    tries: "Try:",
    none: "No example game looks like that.",
    found: "Results:",
  },
  couch: {
    title: "Plug in a controller and sit back",
    text: "Couch mode takes Ludex full screen for the TV. Everything works with a controller, search and filters included.",
    hint: "Try it here: tap a game, or use the arrow keys or your controller.",
    pad: "Controller found. Your turn.",
    row: "Jump back in",
    play: "Play",
    started: "In Ludex, {game} would start now.",
  },
  share: {
    title: "Your gaming year, in pictures",
    text: "Ludex turns it into a review of a few pages, and makes an image for each game you rate. Nothing gets posted: you save them, and share them if you want.",
    cards: [
      { id: "cover", alt: "First page of the 2026 review, its digits filled with covers" },
      { id: "time", alt: "Playtime in 2026, with one line per day played" },
      { id: "game", alt: "Game of the year: Hades" },
      { id: "longest", alt: "Longest session of the year, on Baldur's Gate 3" },
      { id: "avis", alt: "Review of Stray, with a score per category and a short text" },
    ],
  },
  more: {
    title: "Ludex also does this",
    items: [
      { title: "Copies your saves", text: "At the end of each session, emulators included, when Ludex knows their folder." },
      { title: "Takes your images", text: "Cover, background and logo for each game, to pick, paste or drop, then crop." },
      { title: "Keeps your review", text: "A score per category, a short text and an image ready to share." },
      { title: "Watches for deals", text: "Games given away by Epic, Steam and other stores, a wishlist and sale end dates." },
      { title: "Frees up space", text: "The size of each game, uninstalling it, or moving it to another drive." },
      { title: "Compares with friends", text: "Through a file you send each other, no account needed. An online profile exists too, by invitation." },
      { title: "Talks to Discord", text: "Your friends see the current game and its cover. Off by default." },
      { title: "Adapts to you", text: "Text size, reduced motion, high contrast, and everything from the keyboard." },
      { title: "Picks up from Playnite", text: "Your playtime, statuses and favorites, imported in one go." },
    ],
  },
  themes: {
    title: "Pick a theme, the page follows",
    text: "These are the ones in Ludex, with their real colors, corners and fonts. The app has seventeen, counting the one that follows Windows, and you can make your own.",
    legend: "Page theme",
    alt: "The Ludex library in the chosen theme",
  },
  privacy: {
    title: "Your library stays with you",
    text: "No account required, no telemetry, no crash report sent. Your launchers' files are read, never modified.",
    home: "Stays on your PC",
    homeItems: ["The list of your games and folders", "Your playtime and session history", "Your notes, reviews, favorites and collections", "The copies of your saves"],
    away: "Goes over the Internet",
    awayItems: [
      { title: "Steam", text: "receives game titles and numbers, for images, game details and prices." },
      { title: "HowLongToBeat", text: "receives a title, for the time to beat." },
      { title: "Wikidata and Wikipedia", text: "receive the title of an emulated game, for its description." },
      { title: "GitHub", text: "receives nothing about you. Ludex looks for its updates there." },
    ],
    note: "Other services are added depending on what you turn on. Each one sees your IP address, as with any connection.",
    link: "Read the full list",
  },
  install: {
    title: "Windows will warn you, and that is expected",
    text: "The Ludex installer isn't signed: a certificate costs money, and Ludex doesn't have one. Windows therefore doesn't know the publisher and may block the first launch. The code is public, so you can check what the app does.",
    steps: [
      { title: "Download the installer", text: "A single {size} file. No administrator rights needed." },
      { title: "Open it", text: "If the blue screen appears, click \"More info\", then \"Run anyway\"." },
      { title: "Say yes", text: "The first time it opens, Ludex asks before looking for your games." },
    ],
    figure: "The Windows message, simplified",
    dialog: {
      title: "Windows protected your PC",
      text: "Microsoft Defender SmartScreen prevented an unrecognized app from starting.",
      more: "More info",
      run: "Run anyway",
      dont: "Don't run",
      first: "Click here first",
      then: "Then here",
    },
  },
  faq: {
    title: "Before you download",
    items: [
      { title: "Does Ludex replace Steam or Epic?", text: "No. It gathers your games and asks the right launcher to start them, so keep your launchers installed." },
      { title: "I use Playnite, do I lose everything?", text: "No. Ludex brings over your playtime, statuses and favorites." },
      { title: "Does it work on Mac or Linux?", text: "No, only on 64-bit Windows 10 and 11." },
      { title: "How do updates work?", text: "Ludex tells you when a version comes out and checks its signature. Nothing installs without your click." },
      { title: "Which languages?", text: "English, French and eighteen others translated by an AI, so they may contain mistakes." },
      { title: "Is it really free?", text: "Yes. The code is public under the GPL-3.0 license: anyone can read it, check it and change it." },
    ],
  },
  end: { title: "Your games are waiting", notes: "What's new in {version}" },
  footer: {
    label: "Footer links",
    releases: "All versions",
    issues: "Report a problem",
    privacy: "Privacy",
    licence: "GPL-3.0 license",
    support: "Donate",
    online: "Online space, publisher and contact",
    captures: "Screenshots and demos show an example library: playtime and achievements are made up. Game images belong to their publishers.",
    marks: "Ludex is an independent project, not affiliated with the launchers and services mentioned. Their names and logos belong to their owners and are only used to show where each game comes from.",
  },
};

export const TEXTS: Record<SiteLang, SiteTexts> = { fr, en };

const SIZE: Record<SiteLang, string> = {
  fr: `${String(RELEASE.megabytes).replace(".", ",")}\u00a0Mo`,
  en: `${RELEASE.megabytes} MB`,
};

export const fill = (text: string, lang: SiteLang): string =>
  text
    .replace("{version}", RELEASE.version)
    .replace("{next}", NEXT_VERSION ?? "")
    .replace("{count}", String(GAMES.length))
    .replace("{size}", SIZE[lang]);
