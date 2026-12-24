# Site de présentation

Lire avant de toucher à `site/`, à `vite.site.config.ts` ou à la mise en ligne du site.

- **État** : demandé par Nerow le 23 décembre 2026 comme page d'accueil provisoire de l'espace en ligne. Il partage l'adresse du serveur : `/rpc/` et `/regles/` lui sont réservés, le site ne doit rien y mettre. Mise en ligne : `server/publish-site.sh` (voir `server/README.md`).
- **Version annoncée** : la page annonce la 0.4 (décision de Nerow du 23 décembre 2026 : la 0.3 ne sort pas) alors que `releases/latest` donne la 0.2.0. `NEXT_VERSION_PENDING` dans `links.ts` le dit à côté des deux boutons. Le passer à `false` et republier le site dès que la 0.4.0 est sortie. Les captures de `docs/captures` et les deux images de partage montrent la 0.4 depuis le 24 décembre 2026.
- **Fabrication** : `npm run site` construit deux pages sans serveur dans `dist-site/` (`index.html` en français, `en/index.html` en anglais), en chemins relatifs, donc valables à n'importe quelle adresse. `npm run site:preview` les montre sur le port 4180. Pas de serveur de développement : les captures sont hors du dossier `site/`.
- **Rendu** : `render.tsx` transforme `Page.tsx` en HTML au moment de la construction (`runnerImport` de Vite). Le navigateur ne reçoit pas React, seulement `main.ts` (polices et choix du thème).
- **Repris de l'appli, sans copie** : tokens, polices, `LudexMark`, `LauncherIcon`, `ThemeMini`, noms des launchers et des thèmes, captures du README (`docs/captures`). Un nouveau launcher ou un nouveau thème apparaît tout seul. Le nombre de thèmes, de langues et d'émulateurs est écrit dans `texts.ts`, à relire à chaque version.
- **Recopié d'`app.css`** : règles de `.cat` et de `.tmini`, dans `site.css`. Changer les deux ensemble.
- **Tailles** : tokens `--lx-*` de l'appli, plus quelques `--site-*` en tête de `site.css` pour les grands titres et le texte courant, plus grands que dans l'appli.
- **Textes** : `texts.ts`, français puis anglais, mêmes clés. En français, espace insécable avant `?`, `!`, `:`, `;`, `»`, `%` et après `«` (testé).
- **Ce que la page ne dit pas** : aucun chiffre de performance tant que la mesure n'est pas finie, rien sur le pack de soutien. L'espace en ligne n'apparaît que dans le pied de page, tant qu'aucune version publiée ne le contient. Elle dit clairement que l'installeur n'est pas signé et que Windows avertit.
- **Vie privée** : aucune requête vers un autre site, aucun cookie, aucune mesure d'audience (testé).
- **Adresse** : `SITE_URL=https://… npm run site` ajoute `canonical`, `hreflang` et l'image de partage (`site/public/partage-fr.png` et `partage-en.png`, 1200 x 630, photo du haut de la page à refaire si le titre change).
- **Éditeur, contact, hébergeur** : sur la page des règles (`/regles/`), liée au pied de page. Le nom et le contact restent dans `.env` sur le NAS. Si le site change d'adresse, il lui faut ses propres mentions.
- **Reste à faire** : adresse définitive, à déclarer alors dans les README.
