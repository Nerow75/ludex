import { spawn, execSync } from "node:child_process";

const [essais, ...versions] = process.argv.slice(2);
const PORT = 9333;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const milieu = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

const clic = (cible, rang = 0) => `document.querySelectorAll(${JSON.stringify(cible)})[${rang}].click()`;
const section = (id) => clic(`[data-section="${id}"]`);
const ecran = (id) => clic(`[data-screen="${id}"]`);
const bouton = (cible, texte) => `[...document.querySelectorAll(${JSON.stringify(cible)})].find((e) => (e.getAttribute("aria-label") ?? e.textContent).startsWith(${JSON.stringify(texte)})).click()`;
const touche = (key) => `(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "${key}", bubbles: true }))`;
const saisir = (texte) => `(() => { const el = document.querySelector(".search input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(texte)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`;

const ACTIONS = [
  ["Ouvrir l'accueil", section("for-you"), section("library")],
  ["Revenir à la bibliothèque", section("library"), section("for-you"), section("for-you")],
  ["Ouvrir les paramètres", section("settings"), section("library")],
  ["Changer le tri", `(() => { const s = document.querySelector(".bar__select"); s.value = s.options[1 + (i % 2)].value; s.dispatchEvent(new Event("change", { bubbles: true })); })()`, ""],
  ["Taper une lettre", saisir("a"), saisir("")],
  ["Vider la recherche", saisir(""), saisir("aventure 1"), saisir("aventure 1")],
  ["Passer en liste", bouton(".bar__opts button", "Liste"), bouton(".bar__opts button", "Jaquettes moyennes")],
  ["Ouvrir une fiche", clic(".card__hit", 1), touche("Escape")],
  ["Ouvrir le mode canapé", bouton(".side__extra", "Mode canapé"), touche("F11")],
];

async function page() {
  for (let i = 0; i < 600; i++) {
    try {
      const liste = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const p = liste.find((x) => x.type === "page" && !x.url.includes("quick.html") && x.url.includes("tauri"));
      if (p) return p.webSocketDebuggerUrl;
    } catch {}
    await attendre(50);
  }
  throw new Error("page introuvable : lancer ce script sans droits d'administrateur, WebView2 ignore sinon le port de débogage");
}

async function relever(exe) {
  const p = spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: "ignore" });
  const ws = new WebSocket(await page());
  await new Promise((r) => ws.addEventListener("open", r));
  let n = 0;
  const lire = (expression) => new Promise((r, non) => {
    const id = ++n;
    const recu = (m) => {
      const d = JSON.parse(m.data);
      if (d.id !== id) return;
      ws.removeEventListener("message", recu);
      const erreur = d.error ?? d.result.exceptionDetails;
      if (erreur) non(new Error(erreur.exception?.description?.split("\n")[0] ?? erreur.message ?? erreur.text));
      else r(d.result.result?.value ?? null);
    };
    ws.addEventListener("message", recu);
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  const image = `new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }))`;
  const jouer = (code, i) => code && lire(`{ const i = ${i}; ${code}; null }`);
  await attendre(12000);
  await lire(section("library"));
  await attendre(1500);
  const mesures = { jeux: await lire(`document.querySelectorAll("main [data-game]").length`) };
  for (const [nom, faire, defaire, avant] of ACTIONS) {
    const temps = [];
    try {
      await jouer(avant, 0);
      await attendre(700);
      for (let i = 0; i < Number(essais); i++) {
        temps.push(await lire(`(async () => { const i = ${i}; await ${image}; const debut = performance.now(); ${faire}; await ${image}; return performance.now() - debut; })()`));
        await attendre(500);
        await jouer(defaire, i);
        await attendre(500);
      }
    } catch (e) {
      console.log("PASSÉ", nom, e.message);
    }
    await lire(section("library")).catch(() => null);
    await attendre(500);
    mesures[nom] = temps.slice(1);
  }
  ws.close();
  try { execSync(`taskkill /F /T /PID ${p.pid}`, { stdio: "ignore" }); } catch {}
  await attendre(1500);
  return mesures;
}

const releves = Object.fromEntries(versions.map((v) => [v.split("=")[0], {}]));
for (let tour = 0; tour < 2; tour++) {
  for (const v of versions) {
    const [nom, exe] = v.split("=");
    const { jeux, ...mesures } = await relever(exe);
    console.log(`passage ${tour + 1}`, nom, `${jeux} jaquettes rendues`);
    for (const [action, temps] of Object.entries(mesures)) (releves[nom][action] ??= []).push(...temps);
  }
}
for (const [action] of ACTIONS) {
  console.log(`RÉSULTAT ${action} : ${Object.entries(releves).map(([nom, r]) => `${nom} ${r[action]?.length ? milieu(r[action]).toFixed(1) : "?"} ms`).join(", ")}`);
}
