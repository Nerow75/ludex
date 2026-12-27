import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [exe, sortie, attendue] = process.argv.slice(2);
const PORT = 9333;
const FAVORI = "steam:620";
const donnees = join(process.env.APPDATA, "com.ludex.app");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const powershell = (code) => execFileSync("powershell.exe", ["-NoProfile", "-Command", code], { encoding: "utf8" }).trim();
const version = () => powershell(`(Get-Item '${exe}').VersionInfo.ProductVersion`);
const vivants = () => powershell("@(Get-Process ludex -ErrorAction SilentlyContinue).Id -join ' '");

async function ouvrir() {
  spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 300; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === "page" && !p.url.includes("quick.html") && p.url.includes("tauri"));
      if (page) return brancher(page.webSocketDebuggerUrl);
    } catch {}
    await attendre(200);
  }
  throw new Error("page introuvable");
}

async function brancher(adresse) {
  const ws = new WebSocket(adresse);
  await new Promise((r) => ws.addEventListener("open", r));
  let n = 0;
  const demander = (method, params = {}) =>
    new Promise((r) => {
      const id = ++n;
      const recu = (m) => {
        const d = JSON.parse(m.data);
        if (d.id !== id) return;
        ws.removeEventListener("message", recu);
        r(d.result);
      };
      ws.addEventListener("message", recu);
      ws.addEventListener("close", () => r(null), { once: true });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return {
    lire: async (expression) => (await demander("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))?.result?.value,
    photo: async (nom) => writeFileSync(join(sortie, `${nom}.jpg`), Buffer.from((await demander("Page.captureScreenshot", { format: "jpeg", quality: 80 })).data, "base64")),
  };
}

mkdirSync(sortie, { recursive: true });
mkdirSync(donnees, { recursive: true });
writeFileSync(join(donnees, "user-data.json"), JSON.stringify({ favorites: [FAVORI], settings: { welcomeShown: true, scanAllowed: true, trayHintShown: true, language: "fr", whatsNewSeen: version() } }));

const depart = version();
const avant = await ouvrir();
const BOUTON = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Installer et relancer")`;
let vu = false;
for (let i = 0; i < 90 && !vu; i++, await attendre(1000)) vu = await avant.lire(`!!${BOUTON}`);
if (!vu) throw new Error(`${depart} : aucune mise à jour proposée`);
await avant.photo("1-proposee");
const annonce = await avant.lire(`${BOUTON}.closest("[class*=toast]")?.innerText.replace(/\\s+/g, " ")`);
const ancien = vivants();
const debut = Date.now();
await avant.lire(`${BOUTON}.click()`);
let duree = 0;
for (let i = 0; i < 150; i++, await attendre(1000)) {
  const ids = vivants();
  if (version() === attendue && ids && ids !== ancien) {
    duree = Math.round((Date.now() - debut) / 1000);
    break;
  }
}
if (!duree) throw new Error(`mise à jour ratée : version ${version()}, Ludex ${vivants() || "fermé"}`);
await attendre(12000);
if (!vivants()) throw new Error("Ludex s'est refermé après la mise à jour");
powershell("Get-Process ludex | Stop-Process -Force");
await attendre(3000);

const apres = await ouvrir();
await attendre(9000);
await apres.photo("2-relance");
const page = await apres.lire(`document.body.innerText.replace(/\\s+/g, " ").slice(0, 300)`);
if (!JSON.parse(readFileSync(join(donnees, "user-data.json"), "utf8")).favorites.includes(FAVORI)) throw new Error("favori perdu");
powershell("Get-Process ludex | Stop-Process -Force");
console.log(`${depart} vers ${attendue} par le bouton en ${duree} s, relancé tout seul, favori gardé\n« ${annonce} »\n${page}`);
process.exit(0);
