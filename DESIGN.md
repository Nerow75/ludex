---
name: Ludex
description: Lanceur de jeux Windows, une vitrine sombre où la couleur vient des jaquettes.
colors:
  ink: "#0B0B0B"
  surface: "#1A1A1A"
  surface-raised: "#242424"
  line: "#333333"
  text: "#FFFFFF"
  text-soft: "#D9D9D9"
  text-quiet: "#8B8B8B"
  ludex-teal: "#14B8A6"
  teal-text: "#2DD4BF"
  teal-soft: "#0F3B36"
  success: "#5EE08F"
  warning: "#F3BD55"
  danger: "#FF7A7A"
typography:
  display:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.1
  headline:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.15
  title:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  mono:
    fontFamily: "Geist Mono Variable, Consolas, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  xs: "4px"
  inner: "6px"
  s: "8px"
  m: "10px"
  l: "12px"
  full: "999px"
spacing:
  half: "2px"
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "7": "28px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "14": "56px"
  "16": "64px"
  "18": "72px"
components:
  button-play:
    backgroundColor: "{colors.text}"
    textColor: "{colors.ink}"
    rounded: "{rounded.m}"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    height: "40px"
    padding: "0 16px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.text-soft}"
    rounded: "{rounded.m}"
    size: "44px"
  segmented:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.m}"
    height: "40px"
  segmented-option-on:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.inner}"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.text-soft}"
    rounded: "{rounded.s}"
    height: "32px"
  chip-on:
    backgroundColor: "{colors.teal-soft}"
    textColor: "{colors.text}"
  sidebar-item:
    textColor: "{colors.text-quiet}"
    rounded: "{rounded.m}"
    height: "40px"
  sidebar-item-current:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.l}"
    padding: "16px"
  input:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    height: "32px"
---

# Design System: Ludex

## Overview

**Creative North Star : « La vitrine dans le noir »**

Ludex est un meuble sombre et calme où les jaquettes sont la seule lumière. L'interface est monochrome, ses gris ne servent qu'à ranger : fond, surface, surface levée, filet. La couleur arrive par les images des jeux et par une seule teinte d'action, le turquoise du logo (ou l'accent choisi). Le jeu sélectionné prête sa couleur au contour de sa jaquette, et à rien d'autre.

L'appli se pilote à la souris, au clavier et à la manette, sur un bureau comme sur une TV (mode canapé). Tout ce qui se clique a donc un focus visible, une cible d'au moins 24 px et un état choisi lisible sans couleur. Le survol éclaircit un fond ou un contour, il ne déplace rien ; seul l'appui fait un léger `scale`.

Rejeté : dégradés décoratifs, verre dépoli, texte en dégradé, majuscules espacées, barres de couleur collées sur un côté d'une boîte, ombres dures, gris moyen en grand aplat.

**Key Characteristics :**
- Base monochrome, un seul accent, couleur du jeu réservée à la sélection.
- Échelles courtes de tokens `--lx-*` (`src/styles/tokens.css`) : aucune valeur en dur dans `app.css` ni `quick.css`.
- Dix-sept thèmes : cinq essentiels (Sombre par défaut, Clair, Comme Windows, Noir OLED, Contraste élevé), sept sombres et colorés, cinq clairs et colorés, plus les thèmes perso. Aucun n'est verrouillé.
- Texte à 4,5:1 au moins sur les trois fonds de chaque thème (7:1 en Contraste élevé), accent et focus à 3:1.

## Colors

Une palette de rangement, pas de décor : quatre gris, trois textes, un accent, trois états.

### Primary
- **Turquoise Ludex** (#14B8A6, `--lx-accent` en sombre) : remplissages d'action, barres, interrupteurs, focus. Le logo reste toujours turquoise (`--lx-brand`), même quand l'accent change.
- **Texte d'accent** (#2DD4BF, `--lx-accent-text`) : liens, icône de la section en cours, choix coché d'une liste.
- **Pastille cochée** (#0F3B36, `--lx-accent-soft`) : fond d'une puce choisie, texte `--lx-text` dessus.

### Neutral
- **Encre** (#0B0B0B, `--lx-bg`) : fond de la fenêtre, de la barre latérale, des champs.
- **Surface** (#1A1A1A, `--lx-surface`) : cartes, survol des éléments sans fond.
- **Surface levée** (#242424, `--lx-surface-2`) : élément en cours, survol sur une surface, info-bulle.
- **Filet** (#333333, `--lx-border`) : contours et séparateurs, décoratifs (pas de seuil de contraste, sauf en Contraste élevé).
- **Texte, texte doux, texte discret** (#FFFFFF, #D9D9D9, #8B8B8B).

### États
- **Succès** (#5EE08F), **attention** (#F3BD55, aussi `--lx-perfect` pour les succès tous débloqués), **danger** (#FF7A7A). Jamais d'accent ambre, orange ou rouge : ils se confondraient avec ces trois-là.
- **Platine** (`--lx-platinum-1` à `3`) : cadre métallique des jeux à 100 % quand un pack d'éditions le demande. Aussi le bord de la finition « Platine » des cartes à partager, comme **irisé** (`--lx-holo-1` à `5`) pour « Holographique ». Nulle part ailleurs.

### Accents et thèmes
- Accents au choix sous Sombre, Clair, Comme Windows, Noir OLED et Contraste élevé : turquoise, bleu, violet, rose, vert (`[data-accent]`, quatre tokens par accent et par thème, rapports en commentaire de `tokens.css`).
- Thèmes à identité propre, chacun avec son accent (pastilles grisées, `data-accent` retiré par `themeAccentAttribute`) :
  - **Crépuscule** (`dusk`, sombre) : fond #100D1C, surfaces #181430 et #221C3E, texte #F5F2FF, accent rose poudré #F09BCB ; rayons 6, 10, 12, 16 ; ombres teintées d'indigo.
  - **Phosphore** (`phosphor`, sombre) : fond #040806, surfaces #09120C et #0F1D13, texte #D9FFE3, accent #3DF58A, succès en cyan #7FE6FF ; titres en Geist Mono (`--lx-font-title`), rayons 0, 2, 2, 4 ; halo vert sur les cartes et les menus.
  - **Brume** (`mist`, clair) : fond #F2F5F9, cartes blanches #FFFFFF sans contour (`--lx-card-border: transparent`) et ombre bleutée, texte #0E1726, accent #3A5BD9 ; rayons 6, 10, 12, 18.
  - **Abysse** (`abyss`, sombre) : bleu des profondeurs #03192B, accent cyan #4FD8FF, coins doux, lueur cyan sous les menus.
  - **Sous-bois** (`grove`, sombre) : vert forêt #0B1D15, accent jeune pousse #D4E157, coins doux.
  - **Braise** (`ember`, sombre) : charbon brun #1A100B, accent flamme #FF7A3C, coins droits ; attention en jaune, danger en rose pour ne pas se confondre avec l'accent.
  - **Velours** (`velvet`, sombre) : bordeaux de théâtre #2E0719, accent or rose #F2BFA0, coins droits, titres en Bodoni Moda.
  - **Arcade** (`arcade`, sombre) : bleu de borne #12105C, accent jaune #FFE03D, coins droits, titres en Tektur.
  - **Lagon** (`lagoon`, clair) : eau claire #BDEFE6, cartes #EFFFFB sans contour, accent corail #BF4317, coins ronds.
  - **Sorbet** (`sorbet`, clair) : rose glacé #FFD9E4, cartes sans contour, accent framboise #C2185B, coins ronds, titres en Fredoka.
  - **Agrume** (`citrus`, clair) : jaune citron #FFDF3D, cartes blanches au contour d'encre, accent violet #4B2BD6, coins normaux.
  - **Cartouche** (`cartridge`, clair) : écran vert de console portable #BCC98F, accent prune #7B1F5C, coins droits, titres en Pixelify Sans.
- Contour de sélection sur un fond clair : `--lx-ambient` foncé par `--lx-text` à hauteur de `--lx-ambient-ink` (0 % en sombre, 50 à 70 % en clair), pour garder 3:1 quelle que soit la couleur du jeu.
- Rapports WCAG de chaque thème vérifiés par `src/lib/themeTokens.test.ts`.

### Named Rules
**La règle de la seule lumière.** Dans les thèmes essentiels, la couleur saturée vient des jaquettes et de l'accent, aucun autre aplat coloré. Un thème coloré teinte tout son fond d'une seule teinte, avec un seul accent : jamais une deuxième couleur de décor.

**La règle de l'ambiance réservée.** `--lx-ambient` (couleur du jeu sélectionné) ne sert qu'au contour de sélection.

## Typography

**Interface :** Geist Variable (`--lx-font-body`), embarquée. Chinois, japonais, coréen et thaï : police de Windows par `--lx-font-script`. **Chiffres, méta, touches :** Geist Mono Variable (`--lx-font-mono`). **Titres :** `--lx-font-title`, Geist sauf en Phosphore (Geist Mono), Arcade (Tektur), Velours (Bodoni Moda), Sorbet (Fredoka) et Cartouche (Pixelify Sans) ; polices embarquées, chargées seulement quand un thème s'en sert. Chiffres tabulaires partout.

### Hierarchy
- **Display** (600, `--lx-fs-3xl` 28 px, `--lx-fs-4xl` 36 px pour « Ce soir ») : titre d'un jeu sur son visuel.
- **Headline** (500, `--lx-fs-2xl` 22 px) : titre de la fiche, état de l'écran de lancement, titre d'un écran vide.
- **Title** (500, `--lx-fs-xl` 18 px, `--lx-fs-l` 16 px) : titre de section, titre de bloc et de carte.
- **Body** (400, `--lx-fs-m` 14 px, interligne 1,5) : texte courant.
- **Control** (`--lx-fs-s` 13 px) : boutons, listes, filtres, barre latérale repliée en info-bulle.
- **Label** (`--lx-fs-xs` 12 px) : légendes, méta, titres de catégorie.
- **Mono** (`--lx-fs-2xs` 11 px) : touches `kbd`, compteurs. Une phrase qui contient un chiffre (« Ajouté il y a 9 jours ») reste en Geist, chiffres tabulaires.
- Graisses : `--lx-weight-regular` 400, `--lx-weight-medium` 500, `--lx-weight-strong` 600, rien d'autre.
- Le mode canapé, la vitrine partageable et les jaquettes générées gardent une échelle fluide (`clamp`, `em`, `cqw`) qui suit la taille de l'écran ou de l'image.

## Layout

- Grille de 4 px : `--lx-space-half` (2) puis `--lx-space-1` (4) à `--lx-space-18` (72), indice = multiple de 4. Les écarts entre icône et texte sont de 8 px.
- Fenêtre : barre latérale à gauche (224 px ouverte, 64 px repliée), recherche en haut (56 px, 640 px au plus), section dessous avec 40 px de marge latérale . Barre des raccourcis de 40 px par-dessus le bas du contenu, seulement pendant la navigation au clavier ou à la manette.
- Sous 900 px de large, la barre latérale passe en rail ; Ctrl+B l'ouvre alors par-dessus le contenu.
- Grille des jaquettes : `repeat(auto-fill, minmax(<taille>, 1fr))`, 104, 144 ou 196 px au choix, gouttière de 16 px.
- Hauteurs de contrôle : `--lx-control-xs` 24 (puce, interrupteur), `s` 28 (bouton de liste), `m` 32 (bouton compact, filtre, champ sur place), `l` 36 (outils, réglages), `xl` 40 (bouton, barre latérale, onglet, sélecteur), `2xl` 44 (Jouer, bouton icône principal).
- Les dimensions de mise en page (colonnes, largeurs maximales, tailles de jaquette) restent écrites dans la règle qui les porte : ce ne sont pas des échelles.

## Elevation & Depth

À plat par défaut : les niveaux se lisent par le ton (fond, surface, surface levée) et par le filet. L'ombre est réservée à ce qui flotte au-dessus du contenu.

### Shadow Vocabulary
- `--lx-elev-1` (`0 4px 12px -4px`, ombre à 60 %) : info-bulle, bouton Jouer posé sur une jaquette, éventail de l'Explorer.
- `--lx-elev-2` (`0 20px 40px -10px`, 60 %) : menu contextuel, liste déroulante, toast, barre latérale ouverte par-dessus le contenu.
- `--lx-elev-3` (`0 24px 80px`, 60 %) : vitrine partageable, dialogue.
- `--lx-card-shadow` : ombre des cartes, aucune en Sombre, Clair, OLED et Contraste élevé ; indigo en Crépuscule, halo vert en Phosphore, ombre bleutée en Brume.
- `--lx-art-drop`, `--lx-art-glow` : logo et titre posés sur une image.

## Shapes

- Rayons : `--lx-radius-xs` 4 (touches, barres, petites marques), `--lx-radius-s` 8 (jaquettes, petits blocs, champs), `--lx-radius-m` 10 (boutons, contrôles, menus, toasts), `--lx-radius-l` 12 (cartes, fiche, recherche), `--lx-radius-full` (interrupteurs, pastilles rondes).
- `--lx-radius-inner` = `--lx-radius-m` moins 4 px : un élément posé dans un contrôle à 4 px du bord (option d'un `.seg`, entrée de menu, option de liste) garde des coins concentriques.
- Contours de 1 px (`--lx-border`, `--lx-card-border` sur les cartes), 2 px en Contraste élevé.
- Icônes au trait de 1,5, 18 px (`--lx-icon`), 14 px pour les chevrons (`--lx-icon-s`).

## Motion

- Une seule courbe : `--lx-ease` (`cubic-bezier(0.22, 1, 0.36, 1)`, sortie exponentielle).
- Durées : `--lx-dur-1` 120 ms (appui, info-bulle, fondu des libellés), `--lx-dur-2` 160 ms (survol, changement d'état), `--lx-dur-3` 220 ms (panneau, fiche, barre latérale, entrées), `--lx-dur-4` 400 ms (fondu d'image, entrée de l'écran d'accueil).
- Les boucles d'ambiance (fonds du mode canapé, écran de lancement, chargement) gardent leurs durées longues.
- Animations réduites : aucune animation ni transition (règle commune d'`app.css`). Un seul signal, `data-motion="reduced"` sur `<html>`, posé par `applyMotion` (réglage « Animations » de Ludex, ou Windows) : jamais `@media (prefers-reduced-motion)` dans le CSS, `reducedMotion()` et `scrollBehavior()` de `src/lib/accessibility.ts` dans le code.
- Le chat du logo se lève au survol, une seule fois et sans boucle ; c'est la seule exception au « survol qui ne déplace rien ».

## Components

### Boutons
- **Jouer** (`.btn-play`) : blanc cassé (`--lx-text` sur `--lx-bg`), 44 px, rayon m ; survol `--lx-text-2`, appui `scale(.98)`.
- **Secondaire** (`.btn-ghost`) : transparent, filet, 40 px, rayon m ; survol `--lx-surface-2` ; variante `--danger`.
- **Icône** (`.btn-icon`, `.btn-icon--small` 32 px) : transparent, filet, 44 px ; survol `--lx-surface-2` ; `aria-pressed` = texte plein.
- **Outil** (`.top__tools button`, `.side__toggle`) : sans fond, 36 px, texte discret ; survol surface.
- États communs : focus `--lx-focus` 2 px décalé de 2 px (3 px en Contraste élevé), désactivé à `--lx-opacity-disabled` (0,5) sans survol, occupé `aria-busy` (curseur d'attente, icône qui tourne `.is-spinning`).

### Choix
- **Choix de version** (`.versions__switch`) : un Segment à côté de Jouer, `role=radiogroup`, logo et nom du launcher ou de la console ; absent s'il n'y a qu'une version. Sur une jaquette, les logos des launchers partagent la même pastille (`.card__plat`).
- **Segment** (`.seg`) : 40 px, filet, rayon m, options à rayon `inner` ; option choisie `--lx-surface-2` (`aria-pressed` ou `role=radio` + `aria-checked`), entourée en Contraste élevé.
- **Titres en onglets** (`.screens`) : deux écrans proches sous une seule entrée de la barre latérale. Taille d'un titre de page, écran affiché en `--lx-text` souligné de 2 px d'accent, l'autre en `--lx-text-3`. Deux ou trois écrans, pas plus.
- **Barre des launchers** (`.filter-row`) : un Segment d'une seule ligne ; ce qui ne tient pas va dans « + N », le choix en cours reste visible.
- **Index A à Z** (`.letters`) : colonne de lettres de 11 px à droite de la grille, dans la marge ; lettre sans jeu à `--lx-opacity-disabled`.
- **Tuile large** (`.owned`, « Pas installés ») : image 460/215 à `--lx-radius-s`, 208 px au moins, logos des launchers sur `--lx-art-badge` en haut à droite, pastille « Installer » (texte `--lx-art-deep` sur `--lx-on-art`) au survol et au focus seulement, titre puis launchers dessous. Toute la tuile est un seul bouton. Sans image, le titre prend sa place.
- **Puce** (`.chip`) : 32 px, filet, rayon s ; cochée `--lx-accent-soft` et contour d'accent ; ambiance en texte d'accent ; `--add` en pointillés.
- **Pastille de filtre** (`.pill`) : 32 px, × pour retirer.
- **Liste déroulante** (`.pick`, `.bar__select`, `select`) : 40 px ; liste ouverte en `--lx-elev-2`, option cochée en texte d'accent. Un filtre actif prend `--lx-accent-soft` et un contour d'accent (`.is-on`), chevron fin de 7 px.
- **Panneau de filtres** (`.fmenu`) : bouton de 40 px avec le nombre de filtres actifs en pastille d'accent, panneau de 680 px au plus en `--lx-surface`, rayon l, `--lx-elev-2`, une rangée de pastilles par critère, pied avec le nombre de jeux. Au-delà de deux listes de filtres côte à côte, utiliser ce panneau.
- **Interrupteur** (`.switch`, `role=switch`) : 24 px, rayon plein.

- **Carte de thème** (`.tcard`, `ThemeGallery.tsx`) : `role=radio`, miniature de Ludex (`.tmini`) dessinée avec les vrais tokens du thème par `data-theme` et les jaquettes des jeux les plus joués ; choisie : contour du texte et coche.

### Champs
- **Recherche** (`.search`) : 56 px, rayon l, filet qui passe à `--lx-focus` au focus.
- **Champ sur place** (`.inline-input`) : 32 px, fond `--lx-bg`, rayon s ; Entrée valide, Échap annule et rend le focus.
- **Réglette** (`.slider`) : piste de 4 px remplie à l'accent jusqu'à `--slider-fill`, curseur de 16 px sur `--lx-text` ; curseur gris tant que rien n'est choisi.

### Cartes et jaquettes
- **Jaquette** (`.card`, `.cover`) : 2:3, rayon s, contour au survol `--lx-border`, au focus `--lx-focus`, sélection `--lx-ambient`. Au repos, rien d'autre qu'une coupe à 100 % ne se pose en bas de l'image : l'avancement se lit sous le titre, avec un petit trophée. Au survol ou au focus (`.card__over`), un fondu `--lx-art-deep` porte deux lignes de texte, Jouer (`--lx-on-art`, texte `--lx-art-deep`, dans tous les thèmes : l'image, pas le thème, décide du contraste) et « ⋯ », qui ouvre le menu du clic droit.
- **Carte** (`.disk`, `.foot`, `.tonight`, `.strip`, `.perf__card`, `.jday`…) : `--lx-surface`, contour `--lx-card-border`, rayon l, ombre `--lx-card-shadow`.

- **Rangée** (`.shelf`) : jaquettes de 132 px qui défilent en largeur, boutons précédent et suivant de 32 px (`.shelf__moves`) à droite du titre quand tout ne tient pas, éteints au bout. Pas de barre de défilement.
- **Téléchargement** (`.loads__item`) : carte basse, petite jaquette de 40 px, état et débit, barre de 4 px.

### Fiche
- **Chiffre** (`.stat`) : libellé 12 px, valeur 14 px et précision à côté, barre de 3 px en bas quand il y a un but à atteindre (accent, `--lx-perfect` à 100 % des succès). Un chiffre qui a son onglet est un bouton : fond `--lx-surface-2` et chevron au survol.
- Haut : launcher, logo ou titre, une ligne de méta, Jouer. Colonne de droite de 296 px : ce qu'on change souvent (statut, note, collections), courte, puis des volets repliés (`.fold`) pour le reste. Ce qui se lit (durée de vie, avis) va à gauche dans Aperçu, côte à côte (`.fiche__pair`), pour que les deux colonnes finissent à peu près à la même hauteur. Fenêtre de 901 à 1360 px : les onglets prennent toute la largeur, au-dessus des deux colonnes, pour qu'aucun ne soit caché.
- **Volet** (`.fold__head`) : titre 14 px, chevron qui tourne, 36 px. **Action** (`.strip__tool`) : ligne de 36 px, icône et texte. Une icône sans texte est réservée à la barre du haut et aux gestes connus (favori, fermer).

### Premier lancement et ajout de jeux
- Accueil : texte à gauche, mur des jaquettes trouvées à droite, fondu vers `--lx-bg` à gauche et sous les boutons de la fenêtre. Ajout : une ligne par façon d'ajouter, icône d'accent sur pastille de 40 px, zone de dépôt en pointillés.

### Barre latérale (signature)
- Rail fixe : 224 px ouverte, 64 px repliée (Ctrl+B, état retenu dans `ludex.sidebar`). La largeur glisse en 220 ms par-dessus le contenu, la grille passe tout de suite à sa largeur finale ; les libellés s'effacent en 120 ms ; les icônes ne bougent pas (marge `--side-inset` calculée pour centrer l'icône dans le rail).
- Entrée (`.side__item`) : 40 px, texte discret ; survol surface ; section en cours `--lx-surface-2` et icône en texte d'accent.
- Repliée : titres de catégorie remplacés par un filet de même hauteur, icônes du pied empilées, info-bulle (`.side-tip`, `--lx-elev-1`) au survol et au focus avec le raccourci (`kbd`).
- Pied (`.side__foot`) collant en bas, sur `--lx-bg`, une seule rangée : Paramètres, puis Mode canapé et Signaler un problème en icônes de 32 px (`.side__extra`). Quand la liste déborde, elle défile dessous.
- Fenêtre de moins de 900 px : rail forcé ; Ctrl+B ou le bouton l'ouvre par-dessus le contenu (`.is-float`, `--lx-elev-2`), fermée par Échap, un clic ailleurs, un choix ou la sortie du focus.

### Paramètres
- Pages à gauche (`.set__nav`, 232 px, collant, entrées `.set__tab` de 40 px comme la barre latérale), réglages à droite (760 px au plus) ; sous 1 100 px, les pages passent en ligne au-dessus. Groupes espacés de 32 px, titre 16 px, sans filet. Listes longues d'interrupteurs en deux colonnes (`.set__tiles`).

### Menus, toasts, états
- **Menu contextuel** (`.cmenu`) : surface levée, filet, rayon m, `--lx-elev-2` ; entrées 32 px à rayon `inner`.
- **Dialogue** (`.report`) : voile du fond à 72 %, boîte de 600 px au plus (960 px pour « Noter ») sur `--lx-surface`, filet, rayon l, `--lx-elev-3` ; titre 18 px et fermeture en haut, un seul bouton d'accent.
- **Toast** (`.toast`) : surface levée, rayon m, `--lx-elev-2` ; action « Annuler » en texte d'accent.
- **Vide** (`.empty`) : le chat de Ludex en 88 px, endormi (réveillé après une recherche sans résultat), qui se lève au survol, titre 22 px, texte doux, actions secondaires.
- **Chargement** (`.sk`) : reflet entre surface et surface levée, même forme que le contenu attendu.
- **Erreur** (`.notice--error`) : texte `--lx-danger` et filet de danger à 40 %.

## Do's and Don'ts

### Do:
- **Do** passer par un token `--lx-*` pour toute couleur, taille de texte, graisse, espacement, rayon, hauteur de contrôle, ombre et durée ; un token manquant s'ajoute à `tokens.css` et ici.
- **Do** tenir 4,5:1 pour le texte et 3:1 pour l'accent et le focus sur `--lx-bg`, `--lx-surface` et `--lx-surface-2` de chaque thème, vérifiés par `themeTokens.test.ts`.
- **Do** donner à un nouveau contrôle ses états : survol, focus visible, désactivé, occupé, vide et erreur quand ils ont un sens.
- **Do** utiliser `--lx-radius-inner` pour un élément posé dans un contrôle à 4 px du bord.
- **Do** ajouter un nouveau thème à identité propre dans `Theme` et `window_theme` (Rust), `THEMES` (`api.ts`), `THEME_FAMILIES` (`themes.ts`), `THEME_PRESETS` (`customTheme.ts`) et les dictionnaires (nom et phrase de la galerie) ; `themeTokens.test.ts` le vérifie tout seul.

### Don't:
- **Don't** écrire une valeur en px, une couleur ou une durée en dur dans `app.css` ou `quick.css` (dimensions de mise en page exceptées).
- **Don't** déplacer un élément au survol, ni animer autre chose que `transform`, `opacity`, couleurs et largeur de la barre latérale.
- **Don't** poser une barre de couleur sur un seul côté d'une boîte : fond teinté ou contour complet.
- **Don't** utiliser l'accent pour le logo, ni l'ambiance du jeu ailleurs que sur le contour de sélection.
- **Don't** ajouter une troisième taille de rayon proche des autres : choisir dans l'échelle.
