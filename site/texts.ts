import type { Lang } from "../src/lib/i18n";

export type SiteLang = Extract<Lang, "fr" | "en">;

export interface Item {
  title: string;
  text: string;
}

const fr = {
  title: "Ludex, tous tes jeux PC dans une seule bibliothèque",
  description: "Ludex trouve les jeux installés sur ton PC Windows, quel que soit leur launcher, et les lance depuis une seule interface. Gratuit, sans compte, code public.",
  skip: "Aller au contenu",
  nav: { label: "Sections de la page", features: "Fonctions", themes: "Thèmes", privacy: "Confidentialité", install: "Installer" },
  otherLang: "English",
  download: "Télécharger pour Windows",
  pending: {
    download: "Télécharger la 0.2",
    text: "Cette page présente la 0.4, qui arrive bientôt. Le bouton mène à la 0.2, la dernière version sortie : elle n'a pas encore tout ce que tu vois ici.",
    end: "C'est la 0.2. La 0.4 présentée ici arrive bientôt.",
  },
  source: "Voir le code",
  hero: {
    title: "Tous tes jeux PC dans une seule bibliothèque",
    text: "Ludex trouve les jeux installés sur ton PC, quel que soit leur launcher, et les lance d'un clic ou d'un bouton de manette. Pas de compte à créer, rien à configurer.",
    note: "Gratuit, pour Windows 10 et 11 en 64 bits. Windows affiche un avertissement à l'installation :",
    noteLink: "voici pourquoi",
    alt: "Accueil de Ludex : bannière « Ce soir » avec Terraria, parties à reprendre et idées par ambiance",
  },
  launchers: {
    title: "Il connaît déjà tes launchers",
    text: "Ludex lit ce qu'ils ont enregistré sur ton disque, sans rien y changer. Un jeu présent sur deux launchers n'a qu'une carte, et tu choisis la version à lancer.",
    items: [
      { title: "Émulateurs et consoles", text: "Plus de 80 émulateurs et plus de 80 consoles et ordinateurs reconnus. Jaquette, genre et description sont ajoutés quand ils existent." },
      { title: "Jeux sans launcher", text: "Choisis tes dossiers, ou glisse un jeu dans la fenêtre. Les versions d'un même jeu restent ensemble." },
      { title: "Jeux pas installés", text: "Ceux que tu possèdes sur Steam, GOG, Epic Games, Ubisoft, Amazon Games et itch.io, sans les avoir sur ce PC." },
    ] as Item[],
  },
  search: {
    title: "Tape deux lettres, le jeu est là",
    text: "La recherche pardonne les fautes : « gta5 » ou « rocet » suffisent. Alt+Espace ouvre la recherche rapide de n'importe où, même quand Ludex est en arrière-plan.",
    points: ["Grille ou liste, trois tailles de jaquettes", "Filtres par launcher, genre, tag et ambiance", "Collections à la main, ou tenues à jour toutes seules"],
    alt: "Tous les jeux en grille : jaquettes, avancement des succès et filtres par launcher",
    quickAlt: "Recherche rapide : Stardew Valley et Stray proposés en tapant « st »",
  },
  sheet: {
    title: "Tout sur un jeu, au même endroit",
    alt: "Fiche de Hades : temps de jeu, succès, durée de vie, taille et tags",
    items: [
      { title: "Temps de jeu", text: "Mesuré aussi pour Epic, Ubisoft, Riot ou Xbox, tant que Ludex est ouvert." },
      { title: "Succès", text: "Ceux de Steam et de GOG, avec des conseils pour atteindre les 100 %." },
      { title: "Sauvegardes", text: "Copiées à la fin de chaque partie quand Ludex connaît leur dossier." },
      { title: "Configuration", text: "Ce que le jeu demande, comparé à ce que ton PC a vraiment." },
      { title: "Tes images", text: "Jaquette, fond et logo à remplacer par les tiens, puis à recadrer." },
      { title: "Ton avis", text: "Une note par critère, un texte court et une image prête à partager." },
    ] as Item[],
  },
  couch: {
    title: "Branche une manette, installe-toi",
    text: "Le mode canapé passe Ludex en plein écran pour la TV. Tout se fait à la manette, recherche et filtres compris.",
    alt: "Mode canapé : grandes jaquettes en rangées sur l'image de Hades",
  },
  activity: {
    title: "Garde la trace de tes parties",
    stats: { title: "Statistiques", text: "Heures par mois, jeux les plus joués, plus longue série, et un récap de la semaine, du mois et de l'année." },
    statsAlt: "Statistiques : heures et succès par mois, jeux les plus joués, temps par launcher",
    showcase: { title: "Vitrine", text: "Tes succès les plus rares, tes jeux finis à 100 % et ceux auxquels il ne manque presque rien." },
    showcaseAlt: "Vitrine : succès les plus rares, jeux presque finis et jeux à 100 %",
  },
  themes: {
    title: "Essaie un thème sur cette page",
    text: "Ce sont ceux de Ludex, avec leurs vraies couleurs, leurs coins et leurs polices. L'appli en a dix-sept en comptant celui qui suit Windows, et tu peux créer les tiens.",
    legend: "Thème de la page",
  },
  privacy: {
    title: "Ta bibliothèque reste chez toi",
    items: [
      { title: "Aucun compte obligatoire", text: "La bibliothèque se lit sans connexion. Relier GOG ou Epic Games est un choix, coupé par défaut." },
      { title: "Aucune télémétrie", text: "Ni statistiques d'usage, ni rapport de plantage envoyé." },
      { title: "Tes données sur ton disque", text: "Favoris, notes et temps de jeu sont sur ton PC. Tu peux les exporter pour en changer." },
      { title: "Tes launchers intacts", text: "Leurs fichiers sont lus, jamais modifiés. Chaque jeu démarre par son launcher d'origine, ou seul s'il n'en a pas." },
    ] as Item[],
    text: "Pour les images, les fiches et les mises à jour, Ludex contacte des services comme Steam, HowLongToBeat ou GitHub. Leur liste, avec ce qui est envoyé à chacun, est publique.",
    link: "Lire la politique de confidentialité",
  },
  install: {
    title: "Windows va t'avertir, c'est normal",
    text: "L'installeur de Ludex n'est pas signé : un certificat se paie, et Ludex n'en a pas. Windows ne connaît donc pas l'éditeur et peut bloquer le premier lancement. Le code est public, tu peux vérifier ce que fait l'appli.",
    steps: [
      { title: "Télécharge l'installeur", text: "Sur GitHub, prends le fichier qui finit par « x64-setup.exe »." },
      { title: "Ouvre-le", text: "Si l'écran bleu apparaît, clique sur « Informations complémentaires », puis sur « Exécuter quand même »." },
      { title: "C'est tout", text: "Pas besoin de droits administrateur. Ludex cherche tes jeux dès la première ouverture." },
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
      { title: "Ça marche sur Mac ou Linux ?", text: "Non, seulement sur Windows 10 et 11 en 64 bits." },
      { title: "Comment se fait la mise à jour ?", text: "Ludex te prévient quand une version sort et vérifie sa signature. Rien ne s'installe sans ton clic." },
      { title: "Dans quelles langues ?", text: "En français, en anglais et dans dix-huit autres langues traduites par une IA, donc avec des erreurs possibles." },
      { title: "C'est vraiment gratuit ?", text: "Oui. Le code est public sous licence GPL-3.0 : chacun peut le lire, le vérifier et le modifier." },
    ] as Item[],
  },
  end: { title: "Tes jeux t'attendent" },
  footer: {
    label: "Liens de bas de page",
    releases: "Toutes les versions",
    issues: "Signaler un problème",
    privacy: "Confidentialité",
    licence: "Licence GPL-3.0",
    support: "Faire un don",
    online: "Espace en ligne, éditeur et contact",
    captures: "Les captures montrent une bibliothèque d'exemple : temps de jeu et succès sont inventés. Les images des jeux appartiennent à leurs éditeurs.",
    marks: "Ludex est un projet indépendant, sans lien avec les launchers et services cités. Leurs noms et logos appartiennent à leurs propriétaires et servent seulement à dire d'où vient chaque jeu.",
  },
};

export type SiteTexts = typeof fr;

const en: SiteTexts = {
  title: "Ludex, all your PC games in one library",
  description: "Ludex finds the games installed on your Windows PC, whatever their launcher, and starts them from a single place. Free, no account, public code.",
  skip: "Skip to content",
  nav: { label: "Page sections", features: "Features", themes: "Themes", privacy: "Privacy", install: "Install" },
  otherLang: "Français",
  download: "Download for Windows",
  pending: {
    download: "Download version 0.2",
    text: "This page shows version 0.4, which is coming soon. The button leads to 0.2, the latest release: it doesn't have everything you see here yet.",
    end: "This is version 0.2. The 0.4 shown here is coming soon.",
  },
  source: "See the code",
  hero: {
    title: "All your PC games in one library",
    text: "Ludex finds the games installed on your PC, whatever their launcher, and starts them with one click or one controller button. No account to create, nothing to set up.",
    note: "Free, for 64-bit Windows 10 and 11. Windows shows a warning when you install it:",
    noteLink: "here is why",
    alt: "Ludex home: \"Tonight\" banner with Terraria, games to jump back into and ideas by mood",
  },
  launchers: {
    title: "It already knows your launchers",
    text: "Ludex reads what they keep on your disk and changes nothing there. A game found on two launchers gets a single card, and you choose which version to start.",
    items: [
      { title: "Emulators and consoles", text: "Over 80 emulators and over 80 consoles and computers recognized. Cover, genre and description are added when they exist." },
      { title: "Games without a launcher", text: "Pick your folders, or drop a game into the window. Versions of the same game stay together." },
      { title: "Games not installed", text: "The ones you own on Steam, GOG, Epic Games, Ubisoft, Amazon Games and itch.io but don't have on this PC." },
    ],
  },
  search: {
    title: "Type two letters and there it is",
    text: "Search forgives typos: \"gta5\" or \"rocet\" is enough. Alt+Space opens quick search from anywhere, even with Ludex in the background.",
    points: ["Grid or list, three cover sizes", "Filters by launcher, genre, tag and mood", "Collections made by hand, or kept up to date on their own"],
    alt: "All games in a grid: covers, achievement progress and launcher filters",
    quickAlt: "Quick search: Stardew Valley and Stray suggested after typing \"st\"",
  },
  sheet: {
    title: "Everything about a game in one place",
    alt: "Hades game page: playtime, achievements, time to beat, size and tags",
    items: [
      { title: "Playtime", text: "Measured for Epic, Ubisoft, Riot or Xbox too, as long as Ludex is open." },
      { title: "Achievements", text: "The ones from Steam and GOG, with advice for reaching 100%." },
      { title: "Saves", text: "Copied at the end of each session when Ludex knows their folder." },
      { title: "Requirements", text: "What the game asks for, compared with what your PC really has." },
      { title: "Your images", text: "Cover, background and logo you can replace with your own, then crop." },
      { title: "Your review", text: "A score per category, a short text and an image ready to share." },
    ],
  },
  couch: {
    title: "Plug in a controller and sit back",
    text: "Couch mode takes Ludex full screen for the TV. Everything works with a controller, search and filters included.",
    alt: "Couch mode: large covers in rows over the Hades artwork",
  },
  activity: {
    title: "Keep track of what you play",
    stats: { title: "Statistics", text: "Hours per month, most played games, longest streak, and a recap of the week, the month and the year." },
    statsAlt: "Statistics: hours and achievements per month, most played games, time per launcher",
    showcase: { title: "Showcase", text: "Your rarest achievements, the games you took to 100% and those that are almost there." },
    showcaseAlt: "Showcase: rarest achievements, almost finished games and games at 100%",
  },
  themes: {
    title: "Try a theme on this page",
    text: "These are the ones in Ludex, with their real colors, corners and fonts. The app has seventeen, counting the one that follows Windows, and you can make your own.",
    legend: "Page theme",
  },
  privacy: {
    title: "Your library stays with you",
    items: [
      { title: "No account required", text: "The library is read without signing in. Linking GOG or Epic Games is a choice, off by default." },
      { title: "No telemetry", text: "No usage statistics, no crash report sent." },
      { title: "Your data on your disk", text: "Favorites, notes and playtime are on your PC. You can export them when you change it." },
      { title: "Your launchers untouched", text: "Their files are read, never modified. Each game starts through its own launcher, or by itself if it has none." },
    ],
    text: "For images, game details and updates, Ludex contacts services such as Steam, HowLongToBeat or GitHub. The list, with what is sent to each one, is public.",
    link: "Read the privacy policy",
  },
  install: {
    title: "Windows will warn you, and that is expected",
    text: "The Ludex installer isn't signed: a certificate costs money, and Ludex doesn't have one. Windows therefore doesn't know the publisher and may block the first launch. The code is public, so you can check what the app does.",
    steps: [
      { title: "Download the installer", text: "On GitHub, take the file ending in \"x64-setup.exe\"." },
      { title: "Open it", text: "If the blue screen appears, click \"More info\", then \"Run anyway\"." },
      { title: "That's it", text: "No administrator rights needed. Ludex looks for your games the first time it opens." },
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
  end: { title: "Your games are waiting" },
  footer: {
    label: "Footer links",
    releases: "All versions",
    issues: "Report a problem",
    privacy: "Privacy",
    licence: "GPL-3.0 license",
    support: "Donate",
    online: "Online space, publisher and contact",
    captures: "Screenshots show an example library: playtime and achievements are made up. Game images belong to their publishers.",
    marks: "Ludex is an independent project, not affiliated with the launchers and services mentioned. Their names and logos belong to their owners and are only used to show where each game comes from.",
  },
};

export const TEXTS: Record<SiteLang, SiteTexts> = { fr, en };
