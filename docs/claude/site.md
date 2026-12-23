# Site de présentation

Lire avant de toucher à `site/`, à `vite.site.config.ts` ou à la mise en ligne du site.

- **État** : préparé le 23 décembre 2026, en ligne nulle part. L'hébergement et l'adresse sont à décider par Nerow. `ludex.a-nerow.fr` est prévue pour l'espace en ligne, pas pour ce site.
- **À publier avec la 0.3 ou après** : la page décrit la 0.3. Le bouton mène à `releases/latest`, qui donne encore la 0.2.0 tant que la 0.3.0 n'est pas publiée.
- **Fabrication** : `npm run site` construit deux pages sans serveur dans `dist-site/` (`index.html` en français, `en/index.html` en anglais), en chemins relatifs, donc valables à n'importe quelle adresse. `npm run site:preview` les montre sur le port 4180. Pas de serveur de développement : les captures sont hors du dossier `site/`.
- **Rendu** : `render.tsx` transforme `Page.tsx` en HTML au moment de la construction (`runnerImport` de Vite). Le navigateur ne reçoit pas React, seulement `main.ts` (polices et choix du thème).
- **Repris de l'appli, sans copie** : tokens, polices, `LudexMark`, `LauncherIcon`, `ThemeMini`, noms des launchers et des thèmes, captures du README (`docs/captures`). Un nouveau launcher ou un nouveau thème apparaît tout seul. Le nombre de thèmes, de langues et d'émulateurs est écrit dans `texts.ts`, à relire à chaque version.
- **Recopié d'`app.css`** : règles de `.cat` et de `.tmini`, dans `site.css`. Changer les deux ensemble.
- **Tailles** : tokens `--lx-*` de l'appli, plus quelques `--site-*` en tête de `site.css` pour les grands titres et le texte courant, plus grands que dans l'appli.
- **Textes** : `texts.ts`, français puis anglais, mêmes clés. En français, espace insécable avant `?`, `!`, `:`, `;`, `»`, `%` et après `«` (testé).
- **Ce que la page ne dit pas** : aucun chiffre de performance tant que la mesure n'est pas finie, rien sur le pack de soutien ni sur l'espace en ligne. Elle dit clairement que l'installeur n'est pas signé et que Windows avertit.
- **Vie privée** : aucune requête vers un autre site, aucun cookie, aucune mesure d'audience (testé).
- **Adresse** : `SITE_URL=https://… npm run site` ajoute `canonical`, `hreflang` et l'image de partage (`site/public/partage-fr.png` et `partage-en.png`, 1200 x 630, photo du haut de la page à refaire si le titre change).
- **Reste à faire avant la mise en ligne** : choisir l'hébergement et l'adresse, ajouter les mentions légales avec le nom de l'hébergeur, déclarer l'adresse dans les README.
