import { spawn, execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [exe, sortie] = process.argv.slice(2);
const PORT = Number(process.env.LUDEX_PORT ?? 9333);
const PARTIE = Number(process.env.LUDEX_PARTIE ?? 0);
const DONNEES = process.env.APPDATA && join(process.env.APPDATA, "com.ludex.app", "user-data.json");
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
const ecran = () => lire(`document.querySelector(".tabs [aria-current]")?.dataset.screen ?? document.querySelector(".side [aria-current]")?.dataset.section ?? null`);

let rates = 0;
const etape = async (nom, faire) => {
  const avant = erreurs.length;
  let detail = "";
  let bon = true;
  try {
    detail = (await faire()) ?? "";
  } catch (e) {
    bon = false;
    detail = e.message;
    await photo(`rate-${nom.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => {});
  }
  if (!bon) rates++;
  console.log(`${bon ? "ok   " : "ÉCHEC"} ${nom}${detail ? ` : ${detail}` : ""}`);
  for (const e of erreurs.slice(avant)) console.log(`      erreur de la page : ${e.slice(0, 300)}`);
};
const verifier = (vrai, message) => {
  if (!vrai) throw new Error(message);
};

for (const domaine of ["Runtime", "Log", "Page"]) await demander(`${domaine}.enable`);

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
let rang = 1;
for (const entree of entrees) {
  const onglets = [];
  await etape(`entrée ${entree}`, async () => {
    await souris(`.side__item[data-section="${entree}"]`);
    await attendre(900);
    onglets.push(...(await lire(`[...document.querySelectorAll(".tabs__tab")].map((e) => e.dataset.screen)`)));
    await photo(`${String(rang++).padStart(2, "0")}-${entree}`);
    return (await texte("main h2")) ?? (await texte("main"))?.slice(0, 80);
  });
  for (const onglet of onglets) {
    await etape(`onglet ${onglet}`, async () => {
      await souris(`.tabs__tab[data-screen="${onglet}"]`);
      verifier(await jusqua(async () => (await ecran()) === onglet), `écran affiché : ${await ecran()}`);
      await attendre(700);
      verifier((await lire(`document.querySelector("main").innerText.trim().length`)) > 20, "page vide");
      await photo(`${String(rang++).padStart(2, "0")}-${onglet}`);
    });
  }
}

const bibliotheque = async () => {
  await souris(`.side__item[data-section="library"]`);
  await jusqua(() => combien(".tabs__tab"));
  await souris(`.tabs__tab[data-screen="all"]`);
  verifier(await jusqua(() => combien(".card")), "aucune jaquette");
};

await etape("fiche en pleine page", async () => {
  await bibliotheque();
  await souris(".card", { rang: 2 });
  verifier(await jusqua(() => combien(".sheet .strip__title")), "la fiche ne s'ouvre pas");
  await attendre(900);
  await photo("50-fiche");
  const titre = await texte(".sheet .strip__title");
  await souris(`.sheet__steps [data-step="1"]`);
  verifier(await jusqua(async () => (await texte(".sheet .strip__title")) !== titre), "le jeu suivant ne vient pas");
  await echap();
  verifier(await jusqua(async () => (await combien(".sheet")) === 0), "la fiche reste ouverte");
  return titre;
});

await etape("revenir en arrière au clavier et à la souris", async () => {
  await souris(`.tabs__tab[data-screen="tags"]`);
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
}

if (images) console.log(`${images} image(s) absente(s)`);
ws.close();
if (jeu) execSync(`taskkill /F /T /PID ${jeu.pid}`, { stdio: "ignore" });
console.log(rates ? `${rates} étape(s) ratée(s)` : "TOUS LES ÉCRANS SONT PASSÉS");
process.exit(rates ? 1 : 0);
