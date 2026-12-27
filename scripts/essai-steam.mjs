import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

if (!process.env.CI) throw new Error("ce script écrit une fausse bibliothèque Steam : il ne tourne que sur la CI");

const [racine, donnees, fauxJeu, langue = "fr"] = process.argv.slice(2);
const COMPTE = 4242;
const JOUR = 86400;
const maintenant = Math.floor(Date.now() / 1000);

const JEUX = `1145360 Hades|413150 Stardew Valley|620 Portal 2|367520 Hollow Knight|504230 Celeste|1245620 ELDEN RING|292030 The Witcher 3: Wild Hunt|1091500 Cyberpunk 2077|632470 Disco Elysium|1868140 DAVE THE DIVER|1794680 Vampire Survivors|2379780 Balatro|646570 Slay the Spire|105600 Terraria|427520 Factorio|294100 RimWorld|1086940 Baldur's Gate 3|814380 Sekiro: Shadows Die Twice|1174180 Red Dead Redemption 2|730 Counter-Strike 2|550 Left 4 Dead 2|220 Half-Life 2|753640 Outer Wilds|264710 Subnautica|275850 No Man's Sky|548430 Deep Rock Galactic|892970 Valheim|1426210 It Takes Two|268910 Cuphead|588650 Dead Cells|391540 Undertale|304430 INSIDE|48000 LIMBO|383870 Firewatch|501300 What Remains of Edith Finch|1055540 A Short Hike|553420 TUNIC|632360 Risk of Rain 2|782330 DOOM Eternal|289070 Sid Meier's Civilization VI|255710 Cities: Skylines|227300 Euro Truck Simulator 2|582010 Monster Hunter: World|374320 DARK SOULS III|1057090 Ori and the Will of the Wisps|2231450 Pizza Tower|460950 Katana ZERO|1092790 Inscryption|653530 Return of the Obra Dinn|1942280 Brotato`
  .split("|")
  .map((ligne) => ({ appid: ligne.slice(0, ligne.indexOf(" ")), nom: ligne.slice(ligne.indexOf(" ") + 1) }));

let graine = 7;
const hasard = (max) => {
  graine = (graine * 48271) % 2147483647;
  return graine % max;
};
const dossier = (...bouts) => {
  const chemin = join(...bouts);
  mkdirSync(chemin, { recursive: true });
  return chemin;
};
const vdf = (cle, valeur, retrait = "") =>
  typeof valeur === "object"
    ? `${retrait}"${cle}"\n${retrait}{\n${Object.entries(valeur).map(([c, v]) => vdf(c, v, `${retrait}\t`)).join("")}${retrait}}\n`
    : `${retrait}"${cle}"\t\t"${String(valeur).replaceAll("\\", "\\\\")}"\n`;
const binaire = (cle, valeur) => {
  const nom = Buffer.from(`${cle}\0`);
  if (typeof valeur === "string") return Buffer.concat([Buffer.from([1]), nom, Buffer.from(`${valeur}\0`)]);
  if (typeof valeur === "number") {
    const entier = Buffer.alloc(4);
    entier.writeInt32LE(valeur | 0);
    return Buffer.concat([Buffer.from([2]), nom, entier]);
  }
  return Buffer.concat([Buffer.from([0]), nom, ...Object.entries(valeur).map(([c, v]) => binaire(c, v)), Buffer.from([8])]);
};
const fichierBinaire = (chemin, cle, valeur) => writeFileSync(chemin, Buffer.concat([binaire(cle, valeur), Buffer.from([8])]));

const applis = dossier(racine, "steamapps");
const config = dossier(racine, "userdata", String(COMPTE), "config");
const stats = dossier(racine, "appcache", "stats");
dossier(racine, "appcache", "librarycache");
dossier(racine, "config");
writeFileSync(join(applis, "libraryfolders.vdf"), vdf("libraryfolders", { 0: { path: racine, label: "", apps: Object.fromEntries(JEUX.map((j) => [j.appid, "1"])) } }));
writeFileSync(join(racine, "config", "loginusers.vdf"), vdf("users", { [String(76561197960265728n + BigInt(COMPTE))]: { AccountName: "essai", PersonaName: "Essai", MostRecent: "1", Timestamp: maintenant } }));

const temps = {};
const parties = [];
const connus = await Promise.all(
  JEUX.map(({ appid }) =>
    fetch(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}&format=json`)
      .then((r) => r.json())
      .then((r) => r.achievementpercentages.achievements.map((a) => a.name))
      .catch(() => []),
  ),
);
JEUX.forEach(({ appid, nom }, i) => {
  const lieu = nom.replace(/[^A-Za-z0-9 ]/g, "").trim();
  const jeu = dossier(applis, "common", lieu);
  copyFileSync(fauxJeu, join(jeu, `${lieu.replaceAll(" ", "")}.exe`));
  const jamais = i % 5 === 4;
  const minutes = jamais ? 0 : 30 + hasard(i % 3 ? 900 : 6000);
  const dernier = jamais ? 0 : maintenant - (1 + hasard(i < 12 ? 9 : 300)) * JOUR - hasard(40000);
  if (!jamais) temps[appid] = { LastPlayed: dernier, Playtime: minutes };
  writeFileSync(
    join(applis, `appmanifest_${appid}.acf`),
    vdf("AppState", { appid, Universe: 1, name: nom, StateFlags: i === 7 ? 1026 : i === 11 ? 6 : 4, installdir: lieu, LastUpdated: maintenant - JOUR, LastPlayed: dernier, SizeOnDisk: (1 + hasard(90)) * 1073741824, buildid: 1000 + i, BytesToDownload: i === 7 ? 1000000 : 0, BytesDownloaded: i === 7 ? 420000 : 0 }),
  );
  if (!jamais) for (let p = 0; p < 3 + hasard(9); p++) parties.push({ gameId: `steam:${appid}`, start: dernier - p * (1 + hasard(12)) * JOUR, secs: 900 + hasard(7200), launcher: true });
  if (i % 2 || jamais) return;
  const noms = connus[i];
  const total = Math.min(noms.length || 30, 12 + hasard(18));
  const ouverts = i % 6 ? hasard(total) : total;
  const bits = {};
  const dates = {};
  let masque = 0;
  for (let n = 0; n < total; n++) {
    bits[n] = { name: noms[n] ?? `SUCCES_${n}`, bit: n, display: { name: { english: `Achievement ${n + 1}`, french: `Succès ${n + 1}`, token: `T_${n}` }, desc: { english: `Reach step ${n + 1}`, french: `Atteindre l'étape ${n + 1}`, token: `D_${n}` }, hidden: n % 7 === 6 ? "1" : "0" } };
    if (n < ouverts) {
      masque |= 1 << n;
      dates[n] = dernier - (ouverts - n) * 9000;
    }
  }
  fichierBinaire(join(stats, `UserGameStatsSchema_${appid}.bin`), appid, { stats: { 1: { type: "ACHIEVEMENTS", bits } }, gamename: nom, version: "1" });
  fichierBinaire(join(stats, `UserGameStats_${COMPTE}_${appid}.bin`), "cache", { crc: 1, PendingChanges: 0, 1: { data: masque, AchievementTimes: dates } });
});
writeFileSync(join(config, "localconfig.vdf"), vdf("UserLocalConfigStore", { Software: { Valve: { Steam: { apps: temps } } } }));

parties.sort((a, b) => a.start - b.start);
dossier(donnees);
writeFileSync(join(donnees, "sessions.json"), JSON.stringify({ version: 1, sessions: parties }));
writeFileSync(
  join(donnees, "user-data.json"),
  JSON.stringify({
    favorites: ["steam:1145360", "steam:413150", "steam:620"],
    status: { "steam:1145360": "playing", "steam:367520": "playing", "steam:504230": "done", "steam:620": "done", "steam:1245620": "todo" },
    collections: [{ id: "c1", name: "Soirée tranquille", games: ["steam:413150", "steam:1055540", "steam:383870", "steam:304430"] }],
    settings: { welcomeShown: true, scanAllowed: true, whatsNewSeen: JSON.parse(readFileSync("package.json", "utf8")).version, trayHintShown: true, autoSaves: false, language: langue },
  }),
);
console.log(`${JEUX.length} jeux Steam et ${parties.length} parties dans ${racine}`);
