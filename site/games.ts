import type { Platform } from "../src/lib/api";

export interface SiteGame {
  id: string;
  title: string;
  platform: Platform;
  color: string;
  dark: boolean;
  studio: string;
  year: number;
}

export const GAMES: readonly SiteGame[] = [
  { id: "570", title: "Dota 2", platform: "steam", color: "#d9a963", dark: true, studio: "Valve", year: 2013 },
  { id: "620", title: "Portal 2", platform: "steam", color: "#28aee1", dark: true, studio: "Valve", year: 2011 },
  { id: "22380", title: "Fallout: New Vegas", platform: "gog", color: "#af4c1b", dark: false, studio: "Obsidian Entertainment", year: 2010 },
  { id: "105600", title: "Terraria", platform: "steam", color: "#3f7f52", dark: false, studio: "Re-Logic", year: 2011 },
  { id: "227300", title: "Euro Truck Simulator 2", platform: "steam", color: "#7a5a2c", dark: false, studio: "SCS Software", year: 2012 },
  { id: "235460", title: "Metal Gear Rising: Revengeance", platform: "steam", color: "#819dad", dark: true, studio: "PlatinumGames", year: 2014 },
  { id: "252950", title: "Rocket League", platform: "epic", color: "#a55d21", dark: false, studio: "Psyonix", year: 2015 },
  { id: "255710", title: "Cities: Skylines", platform: "epic", color: "#479cc8", dark: true, studio: "Colossal Order", year: 2015 },
  { id: "264710", title: "Subnautica", platform: "steam", color: "#1699ec", dark: true, studio: "Unknown Worlds", year: 2018 },
  { id: "268910", title: "Cuphead", platform: "steam", color: "#edc523", dark: true, studio: "Studio MDHR Entertainment", year: 2017 },
  { id: "271590", title: "Grand Theft Auto V", platform: "rockstar", color: "#da9053", dark: true, studio: "Rockstar North", year: 2015 },
  { id: "289070", title: "Sid Meier’s Civilization VI", platform: "steam", color: "#c09d70", dark: true, studio: "Firaxis Games", year: 2016 },
  { id: "292030", title: "The Witcher 3: Wild Hunt", platform: "gog", color: "#4a5a52", dark: false, studio: "CD PROJEKT RED", year: 2015 },
  { id: "294100", title: "RimWorld", platform: "steam", color: "#835533", dark: false, studio: "Ludeon Studios", year: 2018 },
  { id: "359550", title: "Rainbow Six Siege", platform: "ubisoft", color: "#b77e29", dark: true, studio: "Ubisoft Montreal", year: 2015 },
  { id: "367520", title: "Hollow Knight", platform: "steam", color: "#254041", dark: false, studio: "Team Cherry", year: 2017 },
  { id: "374320", title: "Dark Souls III", platform: "steam", color: "#cdaf28", dark: true, studio: "FromSoftware", year: 2016 },
  { id: "379430", title: "Kingdom Come: Deliverance", platform: "gog", color: "#9c5e19", dark: false, studio: "Warhorse Studios", year: 2018 },
  { id: "391540", title: "Undertale", platform: "steam", color: "#e9e4d8", dark: true, studio: "tobyfox", year: 2015 },
  { id: "413150", title: "Stardew Valley", platform: "steam", color: "#e7a720", dark: true, studio: "ConcernedApe", year: 2016 },
  { id: "427520", title: "Factorio", platform: "steam", color: "#896838", dark: false, studio: "Wube Software", year: 2020 },
  { id: "489830", title: "Skyrim Special Edition", platform: "steam", color: "#4b5661", dark: false, studio: "Bethesda Game Studios", year: 2016 },
  { id: "504230", title: "Celeste", platform: "steam", color: "#a8463e", dark: false, studio: "Maddy Makes Games", year: 2018 },
  { id: "526870", title: "Satisfactory", platform: "steam", color: "#ef9f36", dark: true, studio: "Coffee Stain Studios", year: 2024 },
  { id: "548430", title: "Deep Rock Galactic", platform: "steam", color: "#eaac13", dark: true, studio: "Ghost Ship Games", year: 2020 },
  { id: "582010", title: "Monster Hunter: World", platform: "steam", color: "#70a6cc", dark: true, studio: "CAPCOM", year: 2018 },
  { id: "632470", title: "Disco Elysium", platform: "gog", color: "#d89562", dark: true, studio: "ZA/UM", year: 2019 },
  { id: "646570", title: "Slay the Spire", platform: "steam", color: "#e67740", dark: true, studio: "Mega Crit", year: 2019 },
  { id: "728880", title: "Overcooked! 2", platform: "steam", color: "#48d8ed", dark: true, studio: "Ghost Town Games", year: 2018 },
  { id: "753640", title: "Outer Wilds", platform: "steam", color: "#203b46", dark: false, studio: "Mobius Digital", year: 2020 },
  { id: "812140", title: "Assassin's Creed Odyssey", platform: "ubisoft", color: "#485e78", dark: false, studio: "Ubisoft Quebec", year: 2018 },
  { id: "814380", title: "Sekiro: Shadows Die Twice", platform: "steam", color: "#616a7e", dark: false, studio: "FromSoftware", year: 2019 },
  { id: "870780", title: "Control", platform: "epic", color: "#5b0b0f", dark: false, studio: "Remedy Entertainment", year: 2020 },
  { id: "945360", title: "Among Us", platform: "steam", color: "#6c0b2d", dark: false, studio: "Innersloth", year: 2018 },
  { id: "1086940", title: "Baldur's Gate 3", platform: "steam", color: "#1f517a", dark: false, studio: "Larian Studios", year: 2023 },
  { id: "1091500", title: "Cyberpunk 2077", platform: "gog", color: "#ece813", dark: true, studio: "CD PROJEKT RED", year: 2020 },
  { id: "1145360", title: "Hades", platform: "steam", color: "#713625", dark: false, studio: "Supergiant Games", year: 2020 },
  { id: "1172620", title: "Sea of Thieves", platform: "xbox", color: "#b27f62", dark: true, studio: "Rare", year: 2020 },
  { id: "1174180", title: "Red Dead Redemption 2", platform: "rockstar", color: "#c11017", dark: false, studio: "Rockstar Games", year: 2019 },
  { id: "1237970", title: "Titanfall 2", platform: "ea", color: "#d6b766", dark: true, studio: "Respawn Entertainment", year: 2020 },
  { id: "1245620", title: "Elden Ring", platform: "steam", color: "#ba8c55", dark: true, studio: "FromSoftware", year: 2022 },
  { id: "1332010", title: "Stray", platform: "epic", color: "#d8743a", dark: true, studio: "BlueTwelve Studio", year: 2022 },
  { id: "1426210", title: "It Takes Two", platform: "ea", color: "#efbe3b", dark: true, studio: "Hazelight Studios", year: 2021 },
  { id: "1551360", title: "Forza Horizon 5", platform: "xbox", color: "#ce292f", dark: false, studio: "Playground Games", year: 2021 },
  { id: "2344520", title: "Diablo IV", platform: "battlenet", color: "#965948", dark: false, studio: "Blizzard Entertainment", year: 2023 },
  { id: "2357570", title: "Overwatch", platform: "battlenet", color: "#5c6c95", dark: false, studio: "Blizzard Entertainment", year: 2023 },
];

const pick = (ids: readonly string[]): SiteGame[] => ids.map((id) => GAMES.find((game) => game.id === id)!);

export const SHELF = {
  left: pick(["268910", "870780", "413150", "812140", "620", "1551360", "1145360", "271590", "252950", "504230", "2357570"]),
  right: pick(["1091500", "367520", "1426210", "1245620", "105600", "1174180", "1332010", "1172620", "632470", "1237970", "526870", "2344520"]),
  front: ["1145360", "1091500", "1332010"],
};

export const END_SHELF = pick(["292030", "945360", "1086940", "255710", "548430", "374320"]);

export const COUCH = pick(["1145360", "292030", "1551360", "105600", "1091500", "1245620", "367520"]);
