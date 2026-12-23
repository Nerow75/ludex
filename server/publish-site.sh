#!/bin/sh
set -eu
cd "$(dirname "$0")"
from=${1:?"Usage : sh publish-site.sh DOSSIER_DU_SITE_CONSTRUIT"}
to=web/site
for f in index.html en/index.html assets; do
  [ -e "$from/$f" ] || { echo "ARRET : $from/$f est absent."; exit 1; }
done
[ ! -e "$from/regles" ] || { echo "ARRET : le site contient un dossier regles."; exit 1; }
[ -f "$to/regles/index.html" ] || { echo "ARRET : la page des regles est absente."; exit 1; }
keep=data/site-precedent
rm -rf "$keep.nouveau"
mkdir -p "$keep.nouveau"
cp -R "$to/." "$keep.nouveau/"
rm -rf "$keep"
mv "$keep.nouveau" "$keep"
for f in "$from"/*; do
  [ "$(basename "$f")" = index.html ] || cp -R "$f" "$to/"
done
cp "$from/index.html" "$to/index.html.nouveau"
mv "$to/index.html.nouveau" "$to/index.html"
chmod -R a+rX "$to"
echo "SITE EN PLACE"
