import { spawn, execFileSync, execSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [exe, sortie] = process.argv.slice(2);
const PORT = Number(process.env.LUDEX_PORT ?? 9333);
const PARTIE = Number(process.env.LUDEX_PARTIE ?? 0);
const STEAM = process.env.LUDEX_STEAM === "1";
const MANETTE = process.env.LUDEX_MANETTE;
const OUTIL = process.env.LUDEX_OUTIL;
const DONNEES = process.env.APPDATA && join(process.env.APPDATA, "com.ludex.app", "user-data.json");
const GTA_VI = "other:gta-vi";
const NOTE = "Devant la porte du nord, il manque la clé.";
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(sortie, { recursive: true });

async function adresse() {
  for (let i = 0; i < 600; i++) {
    try {
      const liste = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const p = liste.find((x) => x.type === "page" && !x.url.includes("quick.html") && /tauri|localhost/.test(x.url));
      if (p) return p.webSocketDebuggerUrl;
    } catch {}
    await attendre(100);
  }
  throw new Error("page introuvable : lancer ce script sans droits d'administrateur, WebView2 ignore sinon le port de débogage");
}

const jeu = exe === "-" ? null : spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: "ignore" });
const ws = new WebSocket(await adresse());
await new Promise((r) => ws.addEventListener("open", r));

let n = 0;
const erreurs = [];
let images = 0;
const attentes = new Map();
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id) return attentes.get(d.id)?.(d);
  if (d.method === "Runtime.exceptionThrown") erreurs.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") erreurs.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") {
    if (d.params.entry.source === "network") images++;
    else erreurs.push(`${d.params.entry.text} ${d.params.entry.url ?? ""}`);
  }
});
const demander = (method, params = {}) =>
  new Promise((r, non) => {
    const id = ++n;
    const minuteur = setTimeout(() => non(new Error(`${method} sans réponse`)), 20000);
    attentes.set(id, (d) => {
      clearTimeout(minuteur);
      attentes.delete(id);
      d.error ? non(new Error(d.error.message)) : r(d.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
const lire = async (code) => {
  const r = await demander("Runtime.evaluate", { expression: code, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const texte = (cible) => lire(`document.querySelector(${JSON.stringify(cible)})?.innerText.replace(/\\s+/g, " ").trim() ?? null`);
const nomDeFiche = () => lire(`(() => { const e = document.querySelector(".sheet .strip__title"); return e?.innerText.trim() || e?.querySelector("img")?.alt || null; })()`);
const combien = (cible) => lire(`document.querySelectorAll(${JSON.stringify(cible)}).length`);
const jusqua = async (test, ms = 8000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await attendre(100)) if (await test()) return true;
  return false;
};
const photo = async (nom) => {
  const { data } = await demander("Page.captureScreenshot", { format: "jpeg", quality: 80 });
  writeFileSync(join(sortie, `${nom}.jpg`), Buffer.from(data, "base64"));
};
const souris = async (cible, { button = "left", modifiers = 0, rang = 0 } = {}) => {
  const p = await lire(`(() => { const e = document.querySelectorAll(${JSON.stringify(cible)})[${rang}]; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 120) }; })()`);
  if (!p) throw new Error(`introuvable : ${cible}`);
  await demander("Input.dispatchMouseEvent", { type: "mouseMoved", ...p });
  for (const type of ["mousePressed", "mouseReleased"]) await demander("Input.dispatchMouseEvent", { type, ...p, button, modifiers, clickCount: 1 });
};
const touche = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
  for (const type of ["rawKeyDown", "keyUp"]) await demander("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode, modifiers });
};
const echap = () => touche("Escape", "Escape", 27);
const ecran = () => lire(`document.querySelector(".side__screen[aria-current]")?.dataset.screen ?? document.querySelector(".side [aria-current]")?.dataset.section ?? null`);

let rates = 0;
const SEULEMENT = process.env.LUDEX_SEULEMENT && new RegExp(process.env.LUDEX_SEULEMENT);
const etape = async (nom, faire) => {
  if (SEULEMENT && !SEULEMENT.test(nom)) return;
  const avant = erreurs.length;
  let detail = "";
  let bon = true;
  try {
    detail = (await faire()) ?? "";
  } catch (e) {
    bon = false;
    detail = e.message;
    await photo(`rate-${nom.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => {});
    for (let i = 0; i < 4; i++) await echap().catch(() => {});
  }
  if (!bon) rates++;
  console.log(`${bon ? "ok   " : "ÉCHEC"} ${nom}${detail ? ` : ${detail}` : ""}`);
  for (const e of erreurs.slice(avant)) console.log(`      erreur de la page : ${e.slice(0, 300)}`);
};
const verifier = (vrai, message) => {
  if (!vrai) throw new Error(message);
};

for (const domaine of ["Runtime", "Log", "Page"]) await demander(`${domaine}.enable`);
await demander("Emulation.setFocusEmulationEnabled", { enabled: true });

const appeler = (commande, args = {}) => lire(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(commande)}, ${JSON.stringify(args)})`);
const ouvrirFiche = async (id, onglet) => {
  await bibliotheque();
  await touche("k", "KeyK", 75, 2);
  await demander("Input.insertText", { text: (await lire(`window.__TAURI_INTERNALS__.invoke("quick_games").then((l) => l.find((g) => g.id === ${JSON.stringify(id)}).title)`)) });
  verifier(await jusqua(() => combien(`.card[data-game="${id}"]`)), `${id} introuvable`);
  await attendre(400);
  await souris(`.card[data-game="${id}"]`);
  verifier(await jusqua(() => combien(".sheet .strip__title")), "la fiche ne s'ouvre pas");
  if (!onglet) return;
  verifier(await jusqua(() => combien(`.sheet [id$="${onglet}-tab"]`), 60000), `pas d'onglet ${onglet}`);
  await attendre(900);
  await souris(`.sheet [id$="${onglet}-tab"]`);
  await attendre(700);
};
const fermerFiche = async () => {
  await echap();
  await jusqua(async () => (await combien(".sheet")) === 0);
  await echap();
};
const ecrire = async (rang, valeur) => {
  await lire(`(() => { const e = document.querySelectorAll(".time-form__input")[${rang}]; e.focus(); e.select(); })()`);
  await demander("Input.insertText", { text: valeur });
};

await etape("ouverture", async () => {
  verifier(await jusqua(() => combien(".side [data-section]"), 30000), "pas de barre latérale");
  await attendre(4000);
  await photo("00-ouverture");
  return `${await ecran()}, fenêtre ${await lire("innerWidth + ' x ' + innerHeight + ' à ' + devicePixelRatio")}`;
});

const entrees = await lire(`[...document.querySelectorAll(".side__item[data-section]")].map((e) => e.dataset.section).filter((s) => s !== "settings" && !s.includes(":"))`);
await etape("six entrées et le stockage", async () => {
  verifier(entrees.length === 7, entrees.join(", "));
  return entrees.join(", ");
});
if (STEAM) {
  await etape("Découvrir avec les vraies réponses de Steam", async () => {
    await souris(`.side__item[data-section="${entrees[2]}"]`);
    verifier(await jusqua(() => combien(".side__screen[data-screen=discover]")), "pas d'onglet Idées");
    await souris(".side__screen[data-screen=discover]");
    // Les goûts attendent la fin du premier scan, plus long sur une machine froide.
    verifier(await jusqua(() => combien(".discover__sent"), 30000), "pas de demande d'accord");
    await attendre(800);
    await photo("40-decouvrir-accord");
    const genres = await texte(".discover__sent");
    const debut = Date.now();
    await souris(".discover .btn-play");
    verifier(await jusqua(() => combien(".find"), 90000), `aucune idée : ${await texte(".discover")}`);
    const duree = Date.now() - debut;
    await attendre(5000);
    await photo("41-decouvrir");
    await lire(`[...document.querySelectorAll(".find")].at(-1).scrollIntoView()`);
    await attendre(3000);
    await photo("42-decouvrir-suite");
    return `${duree} ms, ${genres}, ${await combien(".find")} idées : ${await lire(`[...document.querySelectorAll(".find")].slice(0, 12).map((e) => e.innerText.replace(/\\s+/g, " ")).join(" | ")`)}`;
  });
}

let rang = 1;
for (const entree of entrees) {
  const onglets = [];
  await etape(`entrée ${entree}`, async () => {
    await souris(`.side__item[data-section="${entree}"]`);
    await attendre(900);
    onglets.push(...(await lire(`[...document.querySelectorAll(".side__screen")].map((e) => e.dataset.screen)`)));
    await photo(`${String(rang++).padStart(2, "0")}-${entree}`);
    return (await texte("main h2")) ?? (await texte("main"))?.slice(0, 80);
  });
  for (const onglet of onglets) {
    await etape(`onglet ${onglet}`, async () => {
      await souris(`.side__screen[data-screen="${onglet}"]`);
      verifier(await jusqua(async () => (await ecran()) === onglet), `écran affiché : ${await ecran()}`);
      await attendre(700);
      verifier((await lire(`document.querySelector("main").innerText.trim().length`)) > 20, "page vide");
      await photo(`${String(rang++).padStart(2, "0")}-${onglet}`);
    });
  }
}

const bibliotheque = async () => {
  await souris(`.side__item[data-section="library"]`);
  await jusqua(() => combien(".side__screen"));
  await souris(`.side__screen[data-screen="all"]`);
  verifier(await jusqua(() => combien(".card")), "aucune jaquette");
};

await etape("fiche en pleine page", async () => {
  await bibliotheque();
  await souris(".card", { rang: 2 });
  verifier(await jusqua(() => combien(".sheet .strip__title")), "la fiche ne s'ouvre pas");
  await attendre(900);
  await photo("50-fiche");
  const titre = await nomDeFiche();
  await souris(`.sheet__steps [data-step="1"]`);
  verifier(await jusqua(async () => ![null, titre].includes(await nomDeFiche())), "le jeu suivant ne vient pas");
  await echap();
  verifier(await jusqua(async () => (await combien(".sheet")) === 0), "la fiche reste ouverte");
  return titre;
});

await etape("revenir en arrière au clavier et à la souris", async () => {
  await souris(`.side__screen[data-screen="tags"]`);
  verifier(await jusqua(async () => (await ecran()) === "tags"), "Tags ne s'ouvre pas");
  await touche("ArrowLeft", "ArrowLeft", 37, 1);
  verifier(await jusqua(async () => (await ecran()) === "all"), "Alt + gauche ne revient pas");
  await touche("ArrowRight", "ArrowRight", 39, 1);
  verifier(await jusqua(async () => (await ecran()) === "tags"), "Alt + droite n'avance pas");
  await souris("main", { button: "back" });
  verifier(await jusqua(async () => (await ecran()) === "all"), "le bouton de côté ne revient pas");
});

await etape("plusieurs jeux à la fois", async () => {
  await bibliotheque();
  for (const i of [0, 1, 3]) await souris(".card", { rang: i, modifiers: 2 });
  verifier(await jusqua(() => combien(".picks.is-on")), "pas de barre d'actions");
  await attendre(400);
  await photo("51-plusieurs-jeux");
  const barre = await texte(".picks");
  await echap();
  return barre.slice(0, 100);
});

await etape("écran et son par jeu", async () => {
  await bibliotheque();
  await souris(".card", { rang: 0 });
  verifier(await jusqua(() => combien(".sheet .fold__head")), "la fiche ne s'ouvre pas");
  await attendre(700);
  await lire(`[...document.querySelectorAll(".sheet .fold__head")].filter((e) => e.getAttribute("aria-expanded") === "false").forEach((e) => e.click())`);
  verifier(await jusqua(() => combien(".screen__row")), "aucun réglage d'écran");
  await lire(`document.querySelector(".screen__row").scrollIntoView({ block: "center" })`);
  await attendre(500);
  await photo("52-ecran-et-son");
  const choix = await lire(`[...document.querySelectorAll(".screen__row")].map((r) => r.querySelector("span").textContent + " = " + [...r.querySelectorAll("option")].map((o) => o.textContent).join(" / ")).join(" ; ")`);
  await echap();
  return choix;
});

await etape("recherche d'un réglage", async () => {
  await touche("k", "KeyK", 75, 2);
  await demander("Input.insertText", { text: "sauvegardes" });
  await attendre(900);
  await photo("53-recherche");
  await echap();
  await echap();
});

await etape("mode canapé", async () => {
  await touche("F11", "F11", 122);
  verifier(await jusqua(() => combien("[class^=couch]")), "le mode ne s'ouvre pas");
  await attendre(1500);
  await photo("54-canape");
  await touche("F11", "F11", 122);
  verifier(await jusqua(async () => (await combien(".couch")) === 0), "le mode reste ouvert");
});

await etape("paramètres", async () => {
  await touche(",", "Comma", 188, 2);
  await attendre(900);
  await photo("55-parametres");
  await echap();
});

if (STEAM) {
  await etape("J'ai 45 min", async () => {
    await souris(`.side__item[data-section="${entrees[0]}"]`);
    verifier(await jusqua(() => combien(".free .seg button")), "pas de choix de durée");
    const lignes = [];
    for (let i = 0; i < (await combien(".free .seg button")); i++) {
      await souris(".free .seg button", { rang: i });
      await attendre(900);
      lignes.push(`${await lire(`document.querySelectorAll(".free .seg button")[${i}].innerText`)} : ${await lire(`[...document.querySelectorAll(".free__text")].map((e) => e.innerText.replace(/\\s+/g, " ")).join(" | ") || document.querySelector(".free__none")?.innerText`)}`);
    }
    await photo("43-temps-libre");
    return lignes.join(" ; ");
  });

  await etape("fiche d'un jeu Steam", async () => {
    await bibliotheque();
    await souris(`.card[data-game="steam:1145360"]`);
    verifier(await jusqua(() => combien(".sheet .strip__title")), "la fiche ne s'ouvre pas");
    await attendre(6000);
    await photo("44-fiche-steam");
    const vu = [];
    for (let i = 0; i < 6; i++) {
      const bas = await lire(`(() => { const s = [document.querySelector(".sheet"), ...document.querySelectorAll(".sheet *")].find((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (!s) return true; s.scrollTop += s.clientHeight * 0.85; return s.scrollTop + s.clientHeight >= s.scrollHeight - 2; })()`);
      await attendre(1500);
      await photo(`45-fiche-steam-${i}`);
      if (bas) break;
    }
    vu.push(await texte(".sheet"));
    await echap();
    return vu.join(" ").slice(0, 1800);
  });

  await etape("jaquettes de la bibliothèque", async () => {
    await bibliotheque();
    await attendre(5000);
    await photo("46-bibliotheque");
    return lire(`(() => { const i = [...document.querySelectorAll(".card img")]; return i.length + " images, " + i.filter((e) => e.complete && !e.naturalWidth).length + " cassées, " + document.querySelectorAll(".card").length + " cartes"; })()`);
  });

  await etape("recherche par phrase", async () => {
    const sorties = [];
    for (const phrase of ["rpg court", "jeu détente jamais joué", "hads", "thème"]) {
      await touche("k", "KeyK", 75, 2);
      await demander("Input.insertText", { text: phrase });
      await attendre(1500);
      sorties.push(`${phrase} : ${await lire(`[...document.querySelectorAll("main .card")].map((e) => e.dataset.game + " " + (e.querySelector("img")?.alt || e.innerText).trim()).slice(0, 6).join(", ")`)} [${(await texte("main")).slice(0, 160)}]`);
      await photo(`47-recherche-${sorties.length}`);
      await echap();
      await echap();
    }
    return sorties.join(" ; ");
  });
}

if (STEAM) {
  await etape("platine en cours", async () => {
    await souris(`.side__item[data-section="${entrees[0]}"]`);
    verifier(await jusqua(() => combien(".hunt-pick .shelf__hit")), "le choix du jeu n'est pas proposé");
    await attendre(600);
    await photo("48-platine-choix");
    const choix = await texte(".hunt-pick");
    await souris(".hunt-pick .shelf__hit");
    verifier(await jusqua(() => combien(".hunt .goal")), `aucun succès à viser : ${await texte(".hunt")}`);
    await attendre(800);
    await photo("48-platine-en-cours");
    const bandeau = await texte(".hunt");
    if (DONNEES && existsSync(DONNEES)) verifier(JSON.parse(readFileSync(DONNEES, "utf8")).hunt, "le jeu choisi n'est pas enregistré");
    await appeler("set_hunt", { id: null });
    return `${choix.slice(0, 200)} ; ${bandeau.slice(0, 300)}`;
  });

  await etape("astuces sous les succès", async () => {
    await ouvrirFiche("steam:367520", "achievements");
    verifier(await jusqua(() => combien(".sheet .ach__tip"), 20000), `aucune astuce : ${(await texte(".sheet"))?.slice(0, 300)}`);
    const avant = await combien(".sheet .ach__tip");
    verifier((await combien(".sheet .ach__tip--spoiler")) === 0, "un spoiler est lisible d'emblée");
    await lire(`document.querySelector(".sheet .ach__tip").scrollIntoView({ block: "center" })`);
    await photo("49-astuces");
    await lire(`[...document.querySelectorAll(".sheet .ach__veil")].find((e) => e.closest(".ach__text").querySelector(".ach__tip")).click()`);
    verifier(await jusqua(() => combien(".sheet .ach__tip--spoiler")), "la suite ne se découvre pas");
    await photo("49-astuces-suite");
    const lue = await texte(".sheet .ach__tip");
    await fermerFiche();
    return `${avant} astuces, la première : ${lue}`;
  });

  await etape("carte interactive", async () => {
    const ID = "steam:367520";
    const trouves = async () => (await appeler("game_map", { id: ID })).found.length;
    const points = ".sheet .gmap__pt:not([data-off])";
    await ouvrirFiche(ID, "map");
    verifier(await jusqua(() => combien(".sheet .gmap-veil")), "la carte se montre sans demander");
    await photo("50-carte-voile");
    await souris(".sheet .gmap-veil__show");
    verifier(await jusqua(() => lire(`(document.querySelector(".sheet .gmap__img")?.naturalWidth ?? 0) > 0`), 20000), "l'image de la carte ne s'affiche pas");
    verifier(await jusqua(async () => (await combien(".sheet .gmap[data-waiting]")) === 0), "la carte reste en attente");
    const gardees = DONNEES && join(DONNEES, "..", "images", "maps");
    if (gardees) verifier(existsSync(gardees) && readdirSync(gardees).some((f) => f.startsWith("367520-")), "la carte téléchargée n'est pas gardée sur le disque");
    verifier(await jusqua(() => combien(points)), "aucun point sur la carte");
    const total = await combien(".sheet .gmap__pt");
    await attendre(600);
    await photo("50-carte");
    // Des points se recouvrent : viser les deux plus isolés, sinon le clic tombe sur le voisin.
    const [un, deux] = await lire(`(() => {
      const l = [...document.querySelectorAll(${JSON.stringify(points)})].map((e, i) => { const r = e.getBoundingClientRect(); return { i, x: r.x, y: r.y }; });
      const seul = (a) => Math.min(...l.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
      return l.sort((a, b) => seul(b) - seul(a)).slice(0, 2).map((p) => p.i);
    })()`);
    await souris(points, { button: "right", rang: un });
    verifier(await jusqua(async () => (await trouves()) === 1), "le clic droit ne coche pas");
    verifier(await jusqua(() => combien(".sheet .gmap__pt.is-found")), "le point coché ne change pas à l'écran");
    if (DONNEES && existsSync(DONNEES)) verifier(await jusqua(async () => readFileSync(DONNEES, "utf8").includes("mapFound")), "le point coché n'est pas enregistré");
    await souris(points, { rang: deux });
    verifier(await jusqua(() => combien(".sheet .gmap__card")), "le clic gauche n'ouvre pas le détail");
    await attendre(400);
    await photo("50-carte-detail");
    const detail = await texte(".sheet .gmap__card");
    await echap();
    verifier(await jusqua(async () => (await combien(".sheet .gmap__card")) === 0), "Échap ne ferme pas le détail");
    await souris(".sheet .gmap__pt.is-found", { button: "right" });
    verifier(await jusqua(async () => (await trouves()) === 0), "un second clic droit ne décoche pas");
    await souris('.sheet [id$="achievements-tab"]');
    verifier(await jusqua(() => combien(".sheet .ach__mapshow")), "aucun succès ne propose sa carte");
    await souris(".sheet .ach__mapshow");
    verifier(await jusqua(() => combien(".sheet .gmap--mini .gmap__pt")), "la petite carte ne s'ouvre pas sous le succès");
    await lire(`document.querySelector(".sheet .gmap--mini").scrollIntoView({ block: "center" })`);
    await attendre(600);
    await photo("50-carte-sous-succes");
    const sous = await combien(".sheet .gmap--mini .gmap__pt");
    await fermerFiche();
    return `${total} points, détail : ${detail} ; ${sous} points sous le succès`;
  });

  await etape("GTA VI : builds, carte et trophées", async () => {
    const connu = (await appeler("quick_games")).find((g) => g.id === GTA_VI);
    verifier(connu, "aucune fiche pour les builds de GTA VI");
    const builds = (await appeler("game_builds", { id: GTA_VI })).list.map((b) => b.label);
    verifier(builds.length === 3 && ["Vodka", "Series S", "Series X"].every((n) => builds.some((b) => b.includes(n))), `versions : ${builds.join(" / ")}`);
    await ouvrirFiche(GTA_VI, "map");
    await souris(".sheet .gmap-veil__show");
    verifier(await jusqua(() => lire(`(document.querySelector(".sheet .gmap__img")?.naturalWidth ?? 0) > 0`), 30000), "l'image de la carte ne s'affiche pas");
    verifier(await jusqua(async () => (await combien(".sheet .gmap[data-waiting]")) === 0), "la carte reste en attente");
    await attendre(1000);
    await photo("51-gta-vi-carte");
    const carte = await appeler("game_map", { id: GTA_VI });
    const aides = carte.points.filter((p) => p.hint).map((p) => p.id);
    const rang = await lire(`(() => {
      const aides = new Set(${JSON.stringify(aides)});
      return [...document.querySelectorAll(".sheet .gmap__pt")].findIndex((e) => {
        if (!aides.has(e.dataset.point) || e.matches("[data-off]")) return false;
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    })()`);
    verifier(rang >= 0, "aucun lieu avec un indice à l'écran");
    await souris(".sheet .gmap__pt", { rang });
    verifier(await jusqua(() => combien(".sheet .gmap__card .gmap__hint")), "l'indice du lieu n'est pas montré");
    await attendre(400);
    await photo("51-gta-vi-indice");
    const indice = await texte(".sheet .gmap__card");
    await echap();
    await souris('.sheet [id$="achievements-tab"]');
    verifier(await jusqua(() => combien(".sheet .achs__list > li"), 20000), "aucun trophée");
    const trophees = (await appeler("game_achievements", { id: GTA_VI })).length;
    verifier(trophees === 55, `${trophees} trophées au lieu de 55`);
    verifier(await jusqua(() => combien(".sheet .ach__tip")), "aucune astuce");
    await attendre(600);
    await photo("51-gta-vi-trophees");
    const origine = await texte(".sheet .achs__origin");
    const lignes = `${await combien(".sheet .achs__list > li")} lignes, ${await combien(".sheet .ach__tip")} astuces visibles`;
    await fermerFiche();
    return `${builds.join(" / ")} ; ${carte.points.length} lieux, dont ${aides.length} avec un indice ; ${indice} ; ${lignes} ; ${origine}`;
  });

  await etape("extrait vidéo derrière un jeu", async () => {
    const joue = () => lire(`(() => { const v = document.querySelector(".sheet video.art__clip.is-on"); return v && !v.paused && v.currentTime > 0.3 ? v.videoWidth + " x " + v.videoHeight : null; })()`);
    const etat = () => lire(`(() => {
      const v = document.querySelector(".sheet video.art__clip");
      const video = v && { erreur: v.error?.message ?? v.error?.code, reseau: v.networkState, pret: v.readyState, pause: v.paused, temps: v.currentTime, classe: v.className };
      return JSON.stringify({ video, animations: document.documentElement.dataset.motion ?? "normales", focus: document.hasFocus(), cachee: document.hidden });
    })()`);
    // Windows Server coupe les animations d'origine, et l'extrait avec : les deux cas sont imposés.
    const animations = (value) => demander("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
    const origine = await lire(`matchMedia("(prefers-reduced-motion: reduce)").matches`);
    await animations("reduce");
    await ouvrirFiche("steam:1145360");
    await attendre(4000);
    verifier((await combien(".sheet video.art__clip")) === 0, `un extrait malgré les animations réduites : ${await etat()}`);
    await animations("no-preference");
    const debut = Date.now();
    verifier(await jusqua(joue, 40000), `rien ne joue : ${JSON.stringify(await appeler("game_clip", { id: "steam:1145360" }))}, ${await etat()}`);
    const detail = `${await joue()} après ${Date.now() - debut} ms, animations de ce Windows ${origine ? "réduites" : "normales"}`;
    await photo("49-extrait");
    await appeler("set_video_clips", { value: false });
    verifier(await jusqua(async () => !(await joue()), 5000), "le réglage coupé n'arrête pas l'extrait");
    await appeler("set_video_clips", { value: true });
    await demander("Emulation.setEmulatedMedia", { features: [] });
    await fermerFiche();
    return detail;
  });

  await etape("copie de sauvegarde gardée, nommée, supprimée", async () => {
    await ouvrirFiche("steam:367520", "saves");
    const copier = (n) => jusqua(async () => (await appeler("game_saves", { id: "steam:367520" })).copies.length >= n, 20000);
    await appeler("backup_saves", { id: "steam:367520" });
    verifier(await copier(1), "aucune copie");
    await fermerFiche();
    await ouvrirFiche("steam:367520", "saves");
    verifier(await jusqua(() => combien(".saves__tools .chip")), "la copie n'est pas montrée");
    await souris(".saves__tools .chip");
    verifier(await jusqua(() => combien(".saves__copy input")), "pas de champ pour le nom");
    await demander("Input.insertText", { text: "Avant le boss" });
    await touche("Enter", "Enter", 13);
    verifier(await jusqua(async () => (await appeler("game_saves", { id: "steam:367520" })).copies[0]?.name === "Avant le boss"), "le nom n'est pas gardé");
    await photo("49-copie-gardee");
    const [copie] = (await appeler("game_saves", { id: "steam:367520" })).copies;
    verifier(!(await appeler("delete_save_copy", { id: "steam:367520", backupId: copie.id })).some((c) => c.id === copie.id), "la copie reste");
    await fermerFiche();
    return JSON.stringify(copie);
  });

  await etape("filtres qui gardent et qui excluent", async () => {
    await bibliotheque();
    await souris(".fmenu__open");
    verifier(await jusqua(() => combien(".fmenu .chip--duo")), "le menu ne s'ouvre pas");
    const reste = () => texte(".fmenu__foot");
    const lignes = [await reste()];
    await souris(".fmenu .chip__not", { rang: 1 });
    await attendre(500);
    lignes.push(await reste());
    await souris(".fmenu .chip__name", { rang: 6 });
    await attendre(500);
    lignes.push(await reste());
    await photo("49-filtres");
    await echap();
    verifier(await jusqua(() => combien(".pills .pill")), "pas de rappel des filtres");
    lignes.push(await texte(".pills"));
    while (await combien(".pills .pill button")) {
      await souris(".pills .pill button");
      await attendre(300);
    }
    return lignes.join(" ; ");
  });

  await etape("prix du pays choisi", async () => {
    const vu = [];
    const depart = (await appeler("settings")).countryResolved;
    for (const pays of ["BR", "JP", "FR"]) {
      const s = await appeler("set_country", { country: pays });
      await appeler("wishlist_search", { text: "Hades" }).then((l) => vu.push(`${s.countryResolved} ${l[0].title} ${l[0].price.final} ${l[0].price.currency}`));
    }
    await appeler("set_country", { country: "system" });
    verifier(vu[0].endsWith("BRL") && vu[1].endsWith("JPY") && vu[2].endsWith("EUR"), vu.join(" ; "));
    return `Windows : ${depart} ; ${vu.join(" ; ")}`;
  });
}

if (OUTIL) {
  const outil = (...args) => execFileSync(OUTIL, args, { encoding: "utf8" }).trim();
  await etape("vrais boutons de côté de la souris", async () => {
    await bibliotheque();
    await souris(`.side__screen[data-screen="tags"]`);
    verifier(await jusqua(async () => (await ecran()) === "tags"), "Tags ne s'ouvre pas");
    const plan = outil("souris", "1");
    outil("photo", join(sortie, "70-bureau.png"));
    verifier(await jusqua(async () => (await ecran()) === "all"), `le bouton Précédent ne revient pas (${plan}), écran ${await ecran()}`);
    outil("souris", "2");
    verifier(await jusqua(async () => (await ecran()) === "tags"), `le bouton Suivant n'avance pas, écran ${await ecran()}`);
    return plan;
  });

  await etape("écran et son changés pendant la partie, puis remis", async () => {
    const avant = outil("etat");
    await bibliotheque();
    await souris(`.card[data-game="steam:1145360"]`);
    verifier(await jusqua(() => combien(".sheet .fold__head")), "la fiche ne s'ouvre pas");
    await attendre(900);
    await lire(`[...document.querySelectorAll(".sheet .fold__head")].filter((e) => e.getAttribute("aria-expanded") === "false").forEach((e) => e.click())`);
    verifier(await jusqua(() => combien(".screen__row select")), "aucun réglage d'écran");
    const listes = await lire(`[...document.querySelectorAll(".screen__row select")].map((s) => [...s.options].map((o) => o.textContent).join(" / ")).join(" ; ")`);
    for (const i of [0, 1, 2]) {
      await lire(`(() => { const s = document.querySelectorAll(".screen__row select")[${i}]; const o = ${i} === 2 ? s.options[s.options.length - 1] : s.options[1]; if (s.disabled || !o || !o.value) return; s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
      await attendre(700);
    }
    const choisi = await lire(`[...document.querySelectorAll(".screen__row select")].map((s) => s.selectedOptions[0]?.textContent).join(" / ")`);
    await photo("71-reglages");
    await lire(`document.querySelector(".sheet").scrollTop = 0`);
    await souris(".sheet .btn-play");
    verifier(await jusqua(() => combien(".sheet .live"), 60000), "la partie n'est pas vue");
    await attendre(6000);
    const pendant = outil("etat");
    outil("photo", join(sortie, "72-en-partie.png"));
    verifier(await jusqua(async () => (await combien(".sheet .live")) === 0, 480000), "la fin de partie n'est pas vue");
    await attendre(4000);
    const apres = outil("etat");
    await photo("73-apres-partie");
    await echap();
    const bilan = `${listes} | choisi ${choisi} | avant ${avant} | pendant ${pendant} | après ${apres}`;
    verifier(apres === avant, `pas remis comme avant : ${bilan}`);
    return bilan;
  });
}

if (MANETTE) {
  const appuyer = async (...noms) => {
    for (const nom of noms) {
      appendFileSync(MANETTE, `${nom}\n`);
      await attendre(500);
    }
  };
  const choisi = () => lire(`document.activeElement?.closest("[data-game]")?.dataset.game ?? document.querySelector(".is-sel")?.dataset.game ?? document.activeElement?.className ?? null`);
  await etape("manette", async () => {
    await bibliotheque();
    // Depuis l'entrée, droite entre dans la grille ; depuis un petit logo, elle passerait à l'écran suivant.
    await souris(`.side__item[data-section="library"]`);
    await jusqua(async () => {
      await appuyer("Right");
      return lire("[...navigator.getGamepads()].some(Boolean)");
    });
    await appuyer("Right");
    verifier(await jusqua(() => lire(`!!document.activeElement?.closest("[data-game]")`)), "la croix n'entre pas dans la grille");
    await appuyer("Down", "Right");
    const noms = await lire(`[...navigator.getGamepads()].filter(Boolean).map((p) => p.id + " " + p.mapping).join(", ")`);
    verifier(noms, "aucune manette vue par la page");
    const un = await choisi();
    await appuyer("Right", "Right");
    const deux = await choisi();
    verifier(un !== deux, `la sélection ne bouge pas : ${un}`);
    await photo("80-manette");
    await appuyer("X");
    verifier(await jusqua(() => combien(".sheet .strip__title")), "X n'ouvre pas la fiche");
    await appuyer("B");
    verifier(await jusqua(async () => (await combien(".sheet")) === 0), "B ne ferme pas la fiche");
    const avant = await ecran();
    await appuyer("RightShoulder");
    await attendre(800);
    const apres = await ecran();
    verifier(avant !== apres, "RB ne change pas de section");
    await appuyer("Back+Start");
    verifier(await jusqua(() => combien(".couch")), "Vue + Menu n'ouvre pas le mode canapé");
    await attendre(1500);
    await appuyer("Down", "Right", "Right");
    await photo("81-canape-manette");
    const jeuCanape = await texte(".couch__info");
    await appuyer("Back+Start");
    await attendre(1000);
    return `${noms} ; ${un} puis ${deux} ; ${avant} puis ${apres} ; canapé : ${jeuCanape?.slice(0, 200)}`;
  });

  await etape("A encore tenu en revenant d'un jeu", async () => {
    const journal = join(sortie, "..", "steam.txt");
    const lancements = () => (existsSync(journal) ? readFileSync(journal, "utf8").split("\n").filter((l) => l.includes("steam://")).length : 0);
    const devant = () => lire("document.hasFocus()");
    await bibliotheque();
    await touche("k", "KeyK", 75, 2);
    await demander("Input.insertText", { text: "Portal 2" });
    verifier(await jusqua(() => combien('.card[data-game="steam:620"]')), "Portal 2 introuvable");
    await appuyer("Down", "Down");
    // L'émulation du focus, utile au reste de l'essai, ferait croire que Ludex est toujours devant.
    await demander("Emulation.setFocusEmulationEnabled", { enabled: false });
    const avant = lancements();
    const autre = spawn("notepad.exe", [], { stdio: "ignore" });
    try {
      execFileSync(OUTIL, ["devant", "notepad"]);
      verifier(await jusqua(async () => !(await devant()), 15000), "l'autre fenêtre ne passe pas devant Ludex");
      await attendre(1500);
      await appuyer("hold A");
    } finally {
      autre.kill();
    }
    await attendre(800);
    if (!(await devant())) execFileSync(OUTIL, ["devant", "ludex"]);
    const revenu = await jusqua(devant, 15000);
    await attendre(1500);
    const tenu = lancements();
    await appuyer("free A");
    verifier(revenu, "Ludex ne repasse pas devant");
    verifier(tenu === avant, "A encore tenu relance un jeu");
    const choix = await choisi();
    await appuyer("A");
    verifier(await jusqua(async () => lancements() > tenu, 15000), `A ne lance plus rien après son relâchement, choisi : ${choix}`);
    await demander("Emulation.setFocusEmulationEnabled", { enabled: true });
    await echap();
    return `rien avec A tenu, puis un lancement avec un nouvel appui (${choix})`;
  });
}

if (PARTIE) {
  await etape("vraie partie, puis carnet de reprise", async () => {
    await bibliotheque();
    await souris(`.card[data-game="${process.env.LUDEX_JEU}"]`).catch(() => souris(`[data-game="${process.env.LUDEX_JEU}"]`));
    verifier(await jusqua(() => combien(".sheet .btn-play")), "la fiche ne s'ouvre pas");
    await attendre(700);
    await souris(".sheet .btn-play");
    verifier(await jusqua(() => combien(".sheet .live"), 60000), "la partie n'est pas vue");
    console.log("      partie en cours");
    await photo("60-en-jeu");
    verifier(await jusqua(() => combien(".resume-ask"), (PARTIE + 90) * 1000), "aucune question à la fin de la partie");
    await attendre(600);
    await photo("61-question");
    await lire(`document.querySelector(".resume-ask textarea").focus()`);
    await demander("Input.insertText", { text: NOTE });
    await touche("Enter", "Enter", 13);
    verifier(await jusqua(async () => (await texte(".pickup__text")) === NOTE), "la note n'est pas sur la fiche");
    await attendre(500);
    await photo("62-note");
    if (DONNEES && existsSync(DONNEES)) verifier(readFileSync(DONNEES, "utf8").includes(NOTE), "la note n'est pas enregistrée");
    return await texte(".sheet .strip__stats");
  });

  await etape("partie corrigée à la main", async () => {
    await souris('.sheet [id$="sessions-tab"]');
    verifier(await jusqua(() => combien(".sheet .sessions__fix")), "aucune partie à corriger");
    const total = () => texte(".sheet .sessions__total strong");
    const avant = await total();
    await souris(".sheet .sessions__fix");
    verifier(await jusqua(() => combien(".time-form__input")), "pas de champ de durée");
    // Plus court que la partie jouée : une fin dans le futur serait refusée.
    await ecrire(0, "0");
    await ecrire(1, "5");
    await touche("Enter", "Enter", 13);
    verifier(await jusqua(async () => (await total()) !== avant), "le temps total ne suit pas");
    await attendre(500);
    await photo("63-partie-corrigee");
    const apres = await total();
    const [partie] = await appeler("game_history", { id: process.env.LUDEX_JEU });
    verifier(partie.secs === 300, `durée gardée : ${partie.secs} s`);
    return `${avant} puis ${apres}`;
  });
}

if (STEAM) {
  await etape("GTA VI lancé par le script d'un build", async () => {
    const { list } = await appeler("game_builds", { id: GTA_VI });
    await appeler("choose_build", { id: GTA_VI, key: list.find((b) => b.label.includes("Series S")).key });
    await ouvrirFiche(GTA_VI);
    await attendre(900);
    await souris(".sheet .btn-play");
    verifier(await jusqua(() => combien(".sheet .live"), 60000), "la partie n'est pas vue");
    const tourne = () => execSync('tasklist /FI "IMAGENAME eq larp.exe" /NH', { encoding: "utf8" }).includes("larp.exe");
    verifier(tourne(), "le script n'a pas lancé le build");
    await photo("82-gta-vi-en-jeu");
    execSync("taskkill /F /IM larp.exe", { stdio: "ignore" });
    verifier(await jusqua(async () => (await combien(".sheet .live")) === 0, 120000), "la fin de partie n'est pas vue");
    await fermerFiche();
    return "partie vue, puis finie";
  });
}

if (images) console.log(`${images} image(s) absente(s)`);
ws.close();
if (jeu) execSync(`taskkill /F /T /PID ${jeu.pid}`, { stdio: "ignore" });
console.log(rates ? `${rates} étape(s) ratée(s)` : "TOUS LES ÉCRANS SONT PASSÉS");
process.exit(rates ? 1 : 0);
