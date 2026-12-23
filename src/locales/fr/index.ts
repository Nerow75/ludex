// Dictionnaire français, un fichier par espace de noms (`t.<espace>.<clé>`).
import activity from "./activity";
import app from "./app";
import common from "./common";
import extras from "./extras";
import fiche from "./fiche";
import library from "./library";
import review from "./review";
import settings from "./settings";
import welcome from "./welcome";

export const fr = { common, library, app, fiche, settings, activity, extras, review, welcome };

/** Forme de tout dictionnaire : mêmes espaces, mêmes clés, mêmes signatures que le français. */
export type Messages = typeof fr;
