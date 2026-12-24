import type { Platform } from "../src/lib/api";

export interface SiteGame {
  id: string;
  title: string;
  platform: Platform;
  color: string;
  dark: boolean;
}

export const GAMES: readonly SiteGame[] = [
  { id: "620", title: "Portal 2", platform: "steam", color: "#28aee1", dark: true },
  { id: "105600", title: "Terraria", platform: "steam", color: "#3f7f52", dark: false },
  { id: "252950", title: "Rocket League", platform: "epic", color: "#a55d21", dark: false },
  { id: "255710", title: "Cities: Skylines", platform: "epic", color: "#479cc8", dark: true },
  { id: "268910", title: "Cuphead", platform: "steam", color: "#edc523", dark: true },
  { id: "271590", title: "Grand Theft Auto V", platform: "rockstar", color: "#da9053", dark: true },
  { id: "292030", title: "The Witcher 3: Wild Hunt", platform: "gog", color: "#4a5a52", dark: false },
  { id: "367520", title: "Hollow Knight", platform: "steam", color: "#254041", dark: false },
  { id: "374320", title: "Dark Souls III", platform: "steam", color: "#cdaf28", dark: true },
  { id: "413150", title: "Stardew Valley", platform: "steam", color: "#e7a720", dark: true },
  { id: "504230", title: "Celeste", platform: "steam", color: "#a8463e", dark: false },
  { id: "526870", title: "Satisfactory", platform: "steam", color: "#ef9f36", dark: true },
  { id: "548430", title: "Deep Rock Galactic", platform: "steam", color: "#eaac13", dark: true },
  { id: "632470", title: "Disco Elysium", platform: "gog", color: "#d89562", dark: true },
  { id: "812140", title: "Assassin's Creed Odyssey", platform: "ubisoft", color: "#485e78", dark: false },
  { id: "870780", title: "Control", platform: "epic", color: "#5b0b0f", dark: false },
  { id: "945360", title: "Among Us", platform: "steam", color: "#6c0b2d", dark: false },
  { id: "1086940", title: "Baldur's Gate 3", platform: "steam", color: "#1f517a", dark: false },
  { id: "1091500", title: "Cyberpunk 2077", platform: "gog", color: "#ece813", dark: true },
  { id: "1145360", title: "Hades", platform: "steam", color: "#713625", dark: false },
  { id: "1172620", title: "Sea of Thieves", platform: "xbox", color: "#b27f62", dark: true },
  { id: "1174180", title: "Red Dead Redemption 2", platform: "rockstar", color: "#c11017", dark: false },
  { id: "1237970", title: "Titanfall 2", platform: "ea", color: "#d6b766", dark: true },
  { id: "1245620", title: "Elden Ring", platform: "steam", color: "#ba8c55", dark: true },
  { id: "1332010", title: "Stray", platform: "epic", color: "#d8743a", dark: true },
  { id: "1426210", title: "It Takes Two", platform: "ea", color: "#efbe3b", dark: true },
  { id: "1551360", title: "Forza Horizon 5", platform: "xbox", color: "#ce292f", dark: false },
  { id: "2344520", title: "Diablo IV", platform: "battlenet", color: "#965948", dark: false },
  { id: "2357570", title: "Overwatch", platform: "battlenet", color: "#5c6c95", dark: false },
];

const pick = (ids: readonly string[]): SiteGame[] => ids.map((id) => GAMES.find((game) => game.id === id)!);

export const SHELF = {
  left: pick(["268910", "870780", "413150", "812140", "620", "1551360", "1145360", "271590", "252950", "504230", "2357570"]),
  right: pick(["1091500", "367520", "1426210", "1245620", "105600", "1174180", "1332010", "1172620", "632470", "1237970", "526870", "2344520"]),
  front: ["1145360", "1091500", "1332010"],
};

export const END_SHELF = pick(["292030", "945360", "1086940", "255710", "548430", "374320"]);

export const COUCH = pick(["1145360", "292030", "1551360", "105600", "1091500", "1245620", "367520"]);
