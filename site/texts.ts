import type { Lang } from "../src/lib/i18n";
import { LAUNCHERS, THEMES } from "./app";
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
  title: "Ludex : tous tes jeux PC dans un seul launcher gratuit",
  description: "Ludex réunit tes jeux Steam, Epic Games, GOG, Ubisoft, EA et Xbox dans une seule bibliothèque et les lance d'un clic. Gratuit, sans compte, pour Windows.",
  skip: "Aller au contenu",
  nav: { label: "Sections de la page", menu: "Menu", how: "Comment ça marche", tour: "Aperçu", couch: "Sur la télé", themes: "Thèmes", faq: "Questions" },
  otherLang: "English",
  download: "Télécharger pour Windows",
  downloadShort: "Télécharger",
  pending: "Cette page présente la {next}, qui arrive bientôt. Le bouton télécharge la {version}, la dernière version sortie : elle n'a pas encore tout ce que tu vois ici.",
  source: "Voir comment ça marche",
  sendLink: "Envoyer le lien à ton PC",
  hero: {
    title: "Tous tes jeux PC, un seul launcher",
    text: "Un jeu sur Steam, un autre sur Epic, un troisième on ne sait plus où. Ludex les réunit dans une seule bibliothèque et les lance d'un clic.",
    note: "Gratuit, sans compte et sans publicité. Version {version} pour Windows 10 et 11 ({size}).",
    shelf: "Une étagère où sont rangés des jeux venus de Steam, Epic Games, GOG, Ubisoft, EA, Xbox, Rockstar et Battle.net, avec le chat de Ludex assis au milieu",
  },
  tour: {
    title: "Une bibliothèque qui donne envie de jouer",
    text: "Tu vois quoi lancer, où tu en es et ce qu'il te reste à finir.",
    legend: "Écran à montrer",
    screens: [
      {
        id: "pour-toi",
        name: "Accueil",
        alt: "Accueil de Ludex : Elden Ring à platiner avec trois succès à viser, des jeux pour quarante-cinq minutes et les parties à reprendre",
        items: [
          { title: "Ton platine en cours", text: "Choisis un jeu à finir à 100 %. À chaque partie, Ludex te donne trois succès à viser." },
          { title: "Tu n'as que 45 minutes ?", text: "Dis combien de temps tu as : il sort les jeux dont une partie tient dedans." },
          { title: "Ta partie en cours", text: "Tes derniers jeux t'attendent, prêts à repartir d'un clic." },
        ],
      },
      {
        id: "bibliotheque",
        name: "Bibliothèque",
        alt: "Bibliothèque de Ludex en grille : jaquettes, avancement des succès et filtres par launcher",
        items: [
          { title: "Un jeu, une seule carte", text: "Tu l'as sur Steam et sur Epic ? Il n'apparaît qu'une fois, et tu choisis la version à lancer." },
          { title: "Rangée à ta façon", text: "En grille ou en liste, par genre, par launcher ou dans tes propres collections." },
          { title: "Toujours à portée de main", text: "Alt+Espace, quelques lettres, Entrée : le jeu se lance, même si Ludex est en arrière-plan." },
        ],
      },
      {
        id: "fiche",
        name: "Fiche d'un jeu",
        alt: "Page de Hades dans Ludex : temps de jeu, note laissée en quittant, succès et durée de vie",
        items: [
          { title: "Où tu en étais", text: "Laisse-toi un mot en quittant une partie. Il t'attend quand tu y reviens, même des mois après." },
          { title: "Un succès te bloque ?", text: "Sur 450 jeux, GTA VI compris, une astuce t'attend sous son nom. Ce qui dévoile l'histoire reste caché tant que tu ne cliques pas." },
          { title: "Est-ce qu'il va tourner ?", text: "Ce que le jeu demande, comparé à ce que ton PC a vraiment." },
        ],
      },
      {
        id: "carte",
        name: "Cartes",
        alt: "Carte interactive de Hollow Knight dans Ludex : objets déjà trouvés cochés, objets restants et détail d'un lieu",
        items: [
          { title: "Il te manque un objet ?", text: "108 jeux ont leur carte, de Hollow Knight à GTA VI, avec ce qu'il reste à trouver. Clic gauche pour voir l'endroit, clic droit pour cocher." },
          { title: "Elle se coche seule", text: "Pour 17 jeux, dont Hollow Knight et ELDEN RING, Ludex lit ta sauvegarde et coche ce que tu as déjà." },
          { title: "Rien ne t'est dévoilé", text: "La carte reste cachée tant que tu n'as pas choisi de la voir." },
        ],
      },
      {
        id: "decouvrir",
        name: "Découvrir",
        alt: "Page Découvrir de Ludex : Core Keeper en idée du jour, et d'autres jeux choisis selon les goûts du joueur",
        items: [
          { title: "Ton prochain coup de cœur", text: "Des jeux Steam que tu n'as pas encore, choisis d'après ceux que tu aimes. Chaque idée dit pourquoi elle est là." },
          { title: "Rien sans ton accord", text: "Steam ne voit que des genres de jeux, jamais ta bibliothèque. Et seulement une fois que tu as dit oui." },
          { title: "Garde-le pour plus tard", text: "Un jeu te tente ? Ajoute-le à tes souhaits : Ludex te prévient quand il passe en promo." },
        ],
      },
      {
        id: "statistiques",
        name: "Statistiques",
        alt: "Statistiques de Ludex : heures et succès par mois, jeux les plus joués, temps par launcher",
        items: [
          { title: "Tes mois de jeu", text: "Tes heures, tes jeux les plus joués et ta plus longue série de jours." },
          { title: "Ton journal", text: "À quoi tu as joué, quand et combien de temps, jour après jour." },
          { title: "Où passe ton temps", text: "La part de chaque launcher, pour voir lequel tu ouvres vraiment." },
        ],
      },
      {
        id: "vitrine",
        name: "Succès",
        alt: "Vitrine de Ludex : succès les plus rares, jeux presque finis et jeux à 100 %",
        items: [
          { title: "Tes plus belles prises", text: "Les succès que peu de joueurs ont débloqués, mis en avant." },
          { title: "Presque finis", text: "Les jeux auxquels il ne manque que quelques succès. De quoi occuper un week-end." },
          { title: "Tes 100 %", text: "Tous ceux que tu as terminés à fond, avec la date." },
        ],
      },
    ],
  },
  launchers: {
    title: "Steam, Epic Games, GOG et {more} autres",
    text: "Ludex reconnaît {launchers} launchers. Il lit la liste de jeux que chacun garde sur ton PC, et n'y change rien.",
    items: [
      { title: "Tes émulateurs", text: "Plus de 80 sont reconnus, de la Game Boy à la Switch. Tes jeux rétro se rangent à côté de tes jeux PC." },
      { title: "Tes jeux sans launcher", text: "Un jeu dans un dossier, sans boutique derrière ? Glisse-le dans la fenêtre, il a sa place aussi." },
      { title: "Ceux que tu n'as pas installés", text: "Ludex peut aussi montrer les jeux que tu possèdes sans les avoir sur ce PC. Utile avant de racheter un jeu que tu as déjà." },
    ] as Item[],
  },
  how: {
    title: "Il rassemble ce que tes launchers séparent",
    text: "Chaque boutique a son launcher, et chaque launcher sa petite liste. Ludex les lit toutes et t'en montre une seule.",
    legend: "Comparer",
    apart: "Sans Ludex",
    together: "Avec Ludex",
    figure: "Douze jeux répartis dans les fenêtres de huit launchers, puis réunis dans une seule bibliothèque",
    steps: [
      { title: "Tu l'installes", text: "Au premier démarrage, Ludex te demande ton accord avant de chercher tes jeux. Aucun compte à créer, aucun mot de passe à donner." },
      { title: "Tes jeux apparaissent", text: "Ceux de tes launchers, de tes émulateurs et de tes dossiers, avec leurs jaquettes. Rien à ajouter un par un." },
      { title: "Tu cliques sur Jouer", text: "Ludex passe par le bon launcher et le jeu démarre. Tu n'as plus à te rappeler où il est rangé." },
    ] as Item[],
  },
  couch: {
    title: "Dans le canapé, la manette suffit",
    text: "Branche ton PC à la télé. Ludex passe en plein écran, avec de grandes jaquettes, et tout se fait à la manette.",
    hint: "Essaie ici : touche un jeu, ou prends les flèches du clavier ou ta manette.",
    pad: "Manette reconnue. À toi.",
    row: "Reprendre",
    play: "Jouer",
    starting: "Lancement…",
    running: "Bonne partie",
    started: "Dans Ludex, {game} démarrerait maintenant.",
  },
  share: {
    title: "Ton année de jeu mérite un souvenir",
    text: "Tes heures, ton jeu de l'année, ta plus longue session : Ludex les raconte en quelques pages. Garde les images pour toi, ou envoie-les à tes amis.",
    cards: [
      { id: "cover", alt: "Première page de la rétro 2026, les chiffres remplis de jaquettes" },
      { id: "time", alt: "Temps de jeu en 2026, avec un trait par jour joué" },
      { id: "game", alt: "Jeu de l'année : Hades" },
      { id: "longest", alt: "Plus longue session de l'année, sur Baldur's Gate 3" },
      { id: "avis", alt: "Avis sur Stray, avec une note par critère et un texte court" },
    ],
  },
  watch: {
    title: "Joue, Ludex garde un œil sur le reste",
    lead: "Même fenêtre fermée, il reste à côté de l'horloge de Windows et te prévient quand ça compte : une promo, un jeu offert, un disque presque plein.",
    text: "Il copie aussi tes sauvegardes quand une partie se termine, s'il sait où le jeu les range. Et si tu viens de Playnite ou changes de PC, tes favoris te suivent.",
    messages: [
      { title: "Stray en promo : -40 %", text: "16,19 € au lieu de 26,99 €." },
      { title: "Gratuit sur Epic : Control", text: "À récupérer jusqu'au 17 juin." },
      { title: "Disque D: presque plein", text: "41 Go libres sur 1 000 Go (4,1 %). La section Stockage montre les jeux à désinstaller." },
    ] as Item[],
    note: "Exemples de messages. Control a été offert par Epic Games en juin 2021.",
  },
  themes: {
    title: "Fais-en ta bibliothèque",
    text: "{themes} thèmes, du noir profond au rose bonbon. Choisis-en un, toute la page change. Dans Ludex, tu peux aussi créer le tien et changer la jaquette de chaque jeu.",
    legend: "Thème de la page",
    alt: "La bibliothèque de Ludex dans le thème choisi",
  },
  privacy: {
    title: "Tes jeux ne regardent que toi",
    text: "Pas de compte obligatoire, pas de publicité, aucune statistique envoyée. Voici ce qui reste sur ton PC, et ce qui en sort.",
    home: "Reste sur ton PC",
    homeItems: ["La liste de tes jeux et de tes dossiers", "Ton temps de jeu et l'historique de tes parties", "Tes notes, favoris et collections", "Les copies de tes sauvegardes"],
    away: "Part sur Internet",
    awayItems: [
      { title: "Steam", text: "reçoit des titres et des numéros de jeux, pour les images, les fiches et les prix. Des genres aussi, si tu actives Découvrir." },
      { title: "HowLongToBeat", text: "reçoit un titre, pour la durée de vie." },
      { title: "Wikidata et Wikipédia", text: "reçoivent le titre d'un jeu d'émulateur, pour sa description." },
      { title: "GitHub", text: "ne reçoit rien sur toi. Ludex y cherche ses mises à jour." },
    ] as Item[],
    note: "D'autres services s'ajoutent selon ce que tu actives. Chacun voit ton adresse IP, comme pour toute connexion.",
    link: "Lire la liste complète",
  },
  demo: {
    title: "Essayer Ludex dans ton navigateur, sans rien installer",
    description: "Ouvre une vraie bibliothèque Ludex dans ton navigateur : fiches des jeux, statistiques, thèmes et mode canapé. Jeux d'exemple, rien à installer.",
    open: "Essayer sans l'installer",
    openCouch: "Ouvrir le vrai mode canapé",
    tour: "Ce ne sont que des images. La vraie application s'ouvre aussi ici, dans ton navigateur, avec des jeux d'exemple.",
    name: "Essai de Ludex {version}",
    back: "Retour au site",
    full: "Plein écran",
    loading: "Ludex s'ouvre…",
    frame: "Ludex avec une bibliothèque d'exemple",
    steps: "Étape {step} sur 4",
    missions: [
      { id: "play", text: "Choisis un jeu et clique sur Jouer, pour voir." },
      { id: "couch", text: "Et depuis le canapé ? Clique sur la petite télé, en bas à gauche." },
      { id: "theme", text: "Change les couleurs : Paramètres, puis Apparence." },
      { id: "star", text: "Un jeu te plaît ? Mets-lui une étoile." },
    ],
    started: "Chez toi, {game} démarrerait pour de vrai.",
    done: "Tu sais tout. Chez toi, ce sera avec tes jeux.",
    note: "Bibliothèque d'exemple : jeux possédés, heures, prix, amis et avis sont inventés. Rien n'est enregistré.",
    small: { title: "Cet essai a besoin d'un grand écran", text: "Ludex est fait pour un PC. Ouvre cette page sur un ordinateur, ou agrandis la fenêtre." },
  },
  install: {
    title: "Installer Ludex sur Windows",
    text: "Au premier lancement, Windows affiche un avertissement. C'est attendu : l'installeur n'est pas signé, car un certificat d'éditeur se paie et Ludex est gratuit. Deux clics suffisent pour continuer, et le code est public si tu veux vérifier.",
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
    title: "Questions fréquentes",
    items: [
      { title: "C'est quoi, Ludex ?", text: "Un launcher gratuit pour Windows qui réunit les jeux de Steam, Epic Games, GOG, Ubisoft, EA, Battle.net, Xbox et de beaucoup d'autres dans une seule bibliothèque. Tu y lances tes jeux, tu y suis ton temps de jeu et tes succès." },
      { title: "Faut-il garder Steam et Epic Games installés ?", text: "Oui. Ludex ne les remplace pas : il réunit tes jeux, puis demande au bon launcher de les démarrer." },
      { title: "Ludex ou Playnite ?", text: "Ludex est prêt dès l'ouverture : launchers, émulateurs, succès et sauvegardes marchent sans extension à ajouter. Playnite va plus loin si tu aimes tout régler avec des extensions. Si tu en viens, Ludex reprend ton temps de jeu, tes statuts et tes favoris." },
      { title: "Ludex est-il vraiment gratuit ?", text: "Oui, et sans publicité. Le code est public sous licence GPL-3.0 : chacun peut le lire, le vérifier et le modifier." },
      { title: "Est-ce que ça marche sur Mac, Linux ou Steam Deck ?", text: "Non, Ludex ne s'installe que sur Windows 10 et 11 en 64 bits. L'essai dans le navigateur, lui, s'ouvre sur n'importe quel ordinateur." },
      { title: "Comment se font les mises à jour ?", text: "Ludex te prévient quand une version sort et vérifie sa signature. Rien ne s'installe sans ton clic." },
      { title: "Dans quelles langues est-il disponible ?", text: "En français, en anglais et dans dix-huit autres langues, traduites par une IA et donc avec des erreurs possibles." },
    ] as Item[],
  },
  end: { title: "Alors, tu joues à quoi ce soir ?", notes: "Les nouveautés de la {version}" },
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
  title: "Ludex: all your PC games in one free launcher",
  description: "Ludex brings your Steam, Epic Games, GOG, Ubisoft, EA and Xbox games into one library and starts them in one click. Free, no account, for Windows.",
  skip: "Skip to content",
  nav: { label: "Page sections", menu: "Menu", how: "How it works", tour: "Preview", couch: "On the TV", themes: "Themes", faq: "Questions" },
  otherLang: "Français",
  download: "Download for Windows",
  downloadShort: "Download",
  pending: "This page shows version {next}, which is coming soon. The button downloads {version}, the latest release: it doesn't have everything you see here yet.",
  source: "See how it works",
  sendLink: "Send the link to your PC",
  hero: {
    title: "All your PC games, one launcher",
    text: "One game on Steam, another on Epic, a third you can't remember where. Ludex brings them into one library and starts them in one click.",
    note: "Free, no account, no ads. Version {version} for Windows 10 and 11 ({size}).",
    shelf: "A shelf holding games from Steam, Epic Games, GOG, Ubisoft, EA, Xbox, Rockstar and Battle.net, with the Ludex cat sitting in the middle",
  },
  tour: {
    title: "A library that makes you want to play",
    text: "See what to launch, where you left off and what's still to finish.",
    legend: "Screen to show",
    screens: [
      {
        id: "pour-toi",
        name: "Home",
        alt: "Ludex home: Elden Ring to platinum with three achievements to aim for, games that fit in forty-five minutes and games to jump back into",
        items: [
          { title: "Your platinum in progress", text: "Pick a game to finish at 100%. Each time you play, Ludex gives you three achievements to aim for." },
          { title: "Only got 45 minutes?", text: "Say how much time you have: it brings out the games you can fit in." },
          { title: "Pick up where you left off", text: "Your latest games are waiting, one click away." },
        ],
      },
      {
        id: "bibliotheque",
        name: "Library",
        alt: "Ludex library in a grid: covers, achievement progress and launcher filters",
        items: [
          { title: "One game, one card", text: "Own it on both Steam and Epic? It shows up once, and you choose which version to start." },
          { title: "Sorted your way", text: "As a grid or a list, by genre, by launcher or in your own collections." },
          { title: "Always within reach", text: "Alt+Space, a few letters, Enter: the game starts, even with Ludex in the background." },
        ],
      },
      {
        id: "fiche",
        name: "Game page",
        alt: "Hades page in Ludex: playtime, the note left when quitting, achievements and time to beat",
        items: [
          { title: "Where you left off", text: "Leave yourself a note when you stop playing. It is there when you come back, even months later." },
          { title: "Stuck on an achievement?", text: "In 450 games, GTA VI included, a tip is waiting under its name. Anything that spoils the story stays hidden until you click." },
          { title: "Will it run?", text: "What the game asks for, compared with what your PC really has." },
        ],
      },
      {
        id: "carte",
        name: "Maps",
        alt: "Interactive Hollow Knight map in Ludex: items already found are ticked, items left to find and the details of a place",
        items: [
          { title: "Missing an item?", text: "108 games, from Hollow Knight to GTA VI, have a map showing what is left to find. Left-click to see the place, right-click to tick it." },
          { title: "It ticks itself", text: "For 17 games, including Hollow Knight and ELDEN RING, Ludex reads your save and ticks what you already have." },
          { title: "No spoilers", text: "The map stays hidden until you choose to see it." },
        ],
      },
      {
        id: "decouvrir",
        name: "Discover",
        alt: "Ludex Discover page: Core Keeper as today's idea, and other games chosen to suit the player's taste",
        items: [
          { title: "Your next favorite", text: "Steam games you don't have yet, chosen from the ones you love. Each idea tells you why it is there." },
          { title: "Nothing without your say", text: "Steam only sees game genres, never your library. And only once you have said yes." },
          { title: "Keep it for later", text: "Tempted? Add it to your wishlist: Ludex tells you when it goes on sale." },
        ],
      },
      {
        id: "statistiques",
        name: "Statistics",
        alt: "Ludex statistics: hours and achievements per month, most played games, time per launcher",
        items: [
          { title: "Your months of play", text: "Your hours, your most played games and your longest streak of days." },
          { title: "Your journal", text: "What you played, when and for how long, day after day." },
          { title: "Where your time goes", text: "The share of each launcher, to see which one you really open." },
        ],
      },
      {
        id: "vitrine",
        name: "Achievements",
        alt: "Ludex showcase: rarest achievements, almost finished games and games at 100%",
        items: [
          { title: "Your finest catches", text: "The achievements few players have unlocked, front and center." },
          { title: "Almost there", text: "Games that are only a few achievements short. Enough to fill a weekend." },
          { title: "Your 100%", text: "Every game you finished completely, with the date." },
        ],
      },
    ],
  },
  launchers: {
    title: "Steam, Epic Games, GOG and {more} more",
    text: "Ludex recognizes {launchers} launchers. It reads the list of games each one keeps on your PC, and changes nothing there.",
    items: [
      { title: "Your emulators", text: "Over 80 are recognized, from Game Boy to Switch. Your retro games sit next to your PC games." },
      { title: "Games without a launcher", text: "A game in a folder, with no store behind it? Drop it into the window, it belongs there too." },
      { title: "The ones you haven't installed", text: "Ludex can also show the games you own but don't have on this PC. Handy before buying a game you already have." },
    ],
  },
  how: {
    title: "It gathers what your launchers keep apart",
    text: "Every store has its launcher, and every launcher its own little list. Ludex reads them all and shows you just one.",
    legend: "Compare",
    apart: "Without Ludex",
    together: "With Ludex",
    figure: "Twelve games spread across the windows of eight launchers, then gathered in a single library",
    steps: [
      { title: "You install it", text: "The first time it opens, Ludex asks before looking for your games. No account to create, no password to give." },
      { title: "Your games show up", text: "From your launchers, your emulators and your folders, with their covers. Nothing to add one by one." },
      { title: "You click Play", text: "Ludex goes through the right launcher and the game starts. You no longer need to remember where it lives." },
    ],
  },
  couch: {
    title: "On the couch, the controller is enough",
    text: "Plug your PC into the TV. Ludex goes full screen, with big covers, and everything works with a controller.",
    hint: "Try it here: tap a game, or use the arrow keys or your controller.",
    pad: "Controller found. Your turn.",
    row: "Jump back in",
    play: "Play",
    starting: "Launching…",
    running: "Have fun",
    started: "In Ludex, {game} would start now.",
  },
  share: {
    title: "Your gaming year deserves a keepsake",
    text: "Your hours, your game of the year, your longest session: Ludex tells the story in a few pages. Keep the images to yourself, or send them to your friends.",
    cards: [
      { id: "cover", alt: "First page of the 2026 review, its digits filled with covers" },
      { id: "time", alt: "Playtime in 2026, with one line per day played" },
      { id: "game", alt: "Game of the year: Hades" },
      { id: "longest", alt: "Longest session of the year, on Baldur's Gate 3" },
      { id: "avis", alt: "Review of Stray, with a score per category and a short text" },
    ],
  },
  watch: {
    title: "You play, Ludex watches the rest",
    lead: "Even with its window closed, it stays next to the Windows clock and tells you when it matters: a sale, a free game, a drive almost full.",
    text: "It also copies your saves when a session ends, if it knows where the game puts them. And if you come from Playnite or change PC, your favorites follow you.",
    messages: [
      { title: "Stray on sale: -40%", text: "€16.19 instead of €26.99." },
      { title: "Free on Epic: Control", text: "Claim it until June 17." },
      { title: "Drive D: almost full", text: "41 GB free of 1,000 GB (4.1%). The Storage section shows games you could uninstall." },
    ],
    note: "Sample messages. Epic Games gave Control away in June 2021.",
  },
  themes: {
    title: "Make the library yours",
    text: "{themes} themes, from deep black to candy pink. Pick one and the whole page changes. In Ludex, you can also create your own and change the cover of any game.",
    legend: "Page theme",
    alt: "The Ludex library in the chosen theme",
  },
  privacy: {
    title: "Your games are your business",
    text: "No account required, no ads, no usage statistics sent. Here is what stays on your PC, and what leaves it.",
    home: "Stays on your PC",
    homeItems: ["The list of your games and folders", "Your playtime and session history", "Your notes, favorites and collections", "The copies of your saves"],
    away: "Goes over the Internet",
    awayItems: [
      { title: "Steam", text: "receives game titles and numbers, for images, game details and prices. Genres too, if you turn on Discover." },
      { title: "HowLongToBeat", text: "receives a title, for the time to beat." },
      { title: "Wikidata and Wikipedia", text: "receive the title of an emulated game, for its description." },
      { title: "GitHub", text: "receives nothing about you. Ludex looks for its updates there." },
    ],
    note: "Other services are added depending on what you turn on. Each one sees your IP address, as with any connection.",
    link: "Read the full list",
  },
  demo: {
    title: "Try Ludex in your browser, nothing to install",
    description: "Open a real Ludex library in your browser: game pages, statistics, themes and couch mode. Example games, nothing to install.",
    open: "Try it without installing",
    openCouch: "Open the real couch mode",
    tour: "These are only pictures. The real app opens here too, in your browser, with example games.",
    name: "Trying Ludex {version}",
    back: "Back to the site",
    full: "Full screen",
    loading: "Ludex is opening…",
    frame: "Ludex with an example library",
    steps: "Step {step} of 4",
    missions: [
      { id: "play", text: "Pick a game and click Play, just to see." },
      { id: "couch", text: "And from the couch? Click the little TV, bottom left." },
      { id: "theme", text: "Change the colors: Settings, then Appearance." },
      { id: "star", text: "Like a game? Give it a star." },
    ],
    started: "On your PC, {game} would really start.",
    done: "That's all there is to it. On your PC, it will be your games.",
    note: "Example library: owned games, hours, prices, friends and reviews are made up. Nothing is saved.",
    small: { title: "This trial needs a large screen", text: "Ludex is made for a PC. Open this page on a computer, or make the window wider." },
  },
  install: {
    title: "Installing Ludex on Windows",
    text: "The first time, Windows shows a warning. That is expected: the installer isn't signed, because a publisher certificate costs money and Ludex is free. Two clicks are enough to go on, and the code is public if you want to check.",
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
    title: "Frequently asked questions",
    items: [
      { title: "What is Ludex?", text: "A free game launcher for Windows that brings your games from Steam, Epic Games, GOG, Ubisoft, EA, Battle.net, Xbox and many others into one library. You start your games there, and follow your playtime and achievements." },
      { title: "Do I need to keep Steam and Epic Games installed?", text: "Yes. Ludex doesn't replace them: it gathers your games, then asks the right launcher to start them." },
      { title: "Ludex or Playnite?", text: "Ludex is ready as soon as it opens: launchers, emulators, achievements and saves work without adding extensions. Playnite goes further if you like to tune everything with extensions. If you come from it, Ludex brings over your playtime, statuses and favorites." },
      { title: "Is Ludex really free?", text: "Yes, and with no ads. The code is public under the GPL-3.0 license: anyone can read it, check it and change it." },
      { title: "Does it work on Mac, Linux or Steam Deck?", text: "No, Ludex only installs on 64-bit Windows 10 and 11. The browser trial, though, opens on any computer." },
      { title: "How do updates work?", text: "Ludex tells you when a version comes out and checks its signature. Nothing installs without your click." },
      { title: "Which languages is it available in?", text: "English, French and eighteen others, translated by an AI and so possibly with mistakes." },
    ],
  },
  end: { title: "So, what are you playing tonight?", notes: "What's new in {version}" },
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
    .replace("{launchers}", String(LAUNCHERS.length))
    .replace("{more}", String(LAUNCHERS.length - 3))
    .replace("{themes}", String(THEMES.length))
    .replace("{size}", SIZE[lang]);
