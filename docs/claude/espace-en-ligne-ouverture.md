# Ouvrir l'espace en ligne

Espace ouvert le 23/12/2026 sur invitation, à l'adresse de `server/address.txt`. Étapes gardées pour une réouverture ou une autre adresse (`ADRESSE` : l'hôte choisi).

## Avant d'ouvrir

1. **Accord de Nerow** pour l'ouverture, puis pour la version qui contient l'adresse.
2. **Domaine** géré par Cloudflare. Un sous-domaine d'un domaine existant suffit, à deux conditions, à vérifier dans le tableau de bord :
   - « Bot Fight Mode » coupé sur ce domaine (Security Settings, filtre « Bot traffic »). Il vaut pour tout le domaine, peut bloquer une application comme Ludex, et ni une règle WAF ni une Page Rule ne l'évite ([documentation](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)). S'il protège déjà un autre site de ce domaine, prendre un autre domaine plutôt que de le couper.
   - La règle de limite de débit de l'offre gratuite n'est pas déjà prise. Sinon, s'en passer : la base a ses propres limites par profil.
3. **Page des règles** : le nom et le contact se tapent dans `open.sh` sur le NAS, jamais dans le dépôt ni une conversation.
4. **Tunnel** : étapes « Ouvrir à Internet » de `server/README.md`. Celles du tableau de bord ont été relues dans la [documentation](https://developers.cloudflare.com/tunnel/get-started/) le 22/12/2026, jamais essayées.
5. **Contrôle** depuis un autre réseau (téléphone en 4G) : la page des règles s'affiche, puis `sh check.sh` sur le NAS finit par « CONTROLE BON ».
6. **Essai de l'app Windows** contre `https://ADRESSE`, avec un seul profil, avant toute invitation.
7. **Premier profil** : `ludex.first_invite(1)` puis `ludex.make_admin('Pseudo')`.

Refermer à tout moment : `docker compose stop tunnel`.

## Textes publics

Posés le 23/12/2026 avec l'adresse (`server/address.txt`) : `PRIVACY.md`, `PRIVACY.en.md`, les deux README et `settings.about.services`. Ils décrivent la 0.4.
