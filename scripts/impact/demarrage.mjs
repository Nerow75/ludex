import { spawn, execSync } from "node:child_process";

const [tours, ...versions] = process.argv.slice(2);
const PORT = 9333;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const milieu = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

const RELEVE = `(() => {
  localStorage.setItem("ludex.section", "all");
  if (!window.__releve) {
    const r = (window.__releve = { premiers: null, fin: null, nombre: 0 });
    r.minuteur = setInterval(() => {
      const n = document.querySelectorAll("main [data-game]").length;
      const titre = document.querySelector('[data-screen="all"]')?.getAttribute("aria-label") ?? "";
      const total = Number((titre.match(/(\\d[\\d\\s\\u202f]*)$/)?.[1] ?? "0").replace(/\\D/g, ""));
      const t = performance.timeOrigin + performance.now();
      if (n && !r.premiers) { r.premiers = t; r.nombrePremiers = total; }
      if (total !== r.nombre) { r.nombre = total; r.fin = t; }
    }, 5);
  }
  const { minuteur, ...r } = window.__releve;
  return { ...r, vu: (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null) && performance.timeOrigin + performance.getEntriesByName("first-contentful-paint")[0].startTime };
})()`;

async function page() {
  let vu = "aucune réponse";
  for (let i = 0; i < 1500; i++) {
    try {
      const liste = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const p = liste.find((x) => x.type === "page" && !x.url.includes("quick.html") && x.url.includes("tauri"));
      if (p) return p.webSocketDebuggerUrl;
      vu = liste.map((x) => x.url).join(" ");
    } catch {}
    await attendre(5);
  }
  throw new Error(`page introuvable (${vu}) : lancer ce script sans droits d'administrateur, WebView2 ignore sinon le port de débogage`);
}

async function lancer(exe) {
  const debut = Date.now();
  const p = spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: "ignore" });
  const ws = new WebSocket(await page());
  await new Promise((r) => ws.addEventListener("open", r));
  let n = 0;
  const lire = () => new Promise((r) => {
    const id = ++n;
    const recu = (m) => { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener("message", recu); r(d.result?.result?.value ?? null); } };
    ws.addEventListener("message", recu);
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: RELEVE, returnByValue: true } }));
  });
  let r = null;
  for (let i = 0; i < 160; i++) { r = (await lire()) ?? r; await attendre(50); }
  ws.close();
  try { execSync(`taskkill /F /T /PID ${p.pid}`, { stdio: "ignore" }); } catch {}
  await attendre(1500);
  return { fenetre: r.vu && Math.round(r.vu - debut), jeux: r.premiers && Math.round(r.premiers - debut), combien: r.nombrePremiers, complet: r.fin && Math.round(r.fin - debut), total: r.nombre };
}

const releves = Object.fromEntries(versions.map((v) => [v, []]));
for (let t = 0; t <= Number(tours); t++) {
  for (const v of versions) {
    const [nom, exe] = v.split("=");
    const r = await lancer(exe);
    console.log(t ? `tour ${t}` : "préparation", nom, JSON.stringify(r));
    if (t) releves[v].push(r);
  }
}
for (const [v, l] of Object.entries(releves)) {
  console.log(`RÉSULTAT ${v.split("=")[0]} : fenêtre ${milieu(l.map((r) => r.fenetre))} ms, premiers jeux ${milieu(l.map((r) => r.jeux))} ms (${l[0].combien}), bibliothèque complète ${milieu(l.map((r) => r.complet))} ms (${l[0].total})`);
}
