import type { Gift, GiftShop } from "./api";
import { freeDay } from "./freeGames";
import { t } from "./i18n";

export const GIFTS_SHOWN = 4;

const SHOPS: Record<Exclude<GiftShop, "drmfree">, string> = {
  steam: "Steam",
  gog: "GOG",
  ubisoft: "Ubisoft",
  ea: "EA",
  battlenet: "Battle.net",
  itch: "itch.io",
};

export const shopLabel = (shop: GiftShop): string => (shop === "drmfree" ? t.library.giveaways.drmFree : SHOPS[shop]);

export const giftMeta = (gift: Pick<Gift, "end">): string => (gift.end ? t.library.freeGames.until(freeDay(gift.end)) : t.library.giveaways.noEnd);

export function giftLabel(gift: Gift): string {
  const parts = [gift.title, shopLabel(gift.shop), giftMeta(gift)];
  if (gift.owned) parts.push(t.library.freeGames.ownedLabel);
  return parts.join(", ");
}

export const fromElsewhere = (gifts: readonly Pick<Gift, "shop">[]): boolean => gifts.some((g) => g.shop !== "steam");

export function giftToast(gifts: readonly Pick<Gift, "title" | "shop">[]): { title: string; detail: string } | null {
  if (gifts.length === 0) return null;
  const g = t.library.giveaways;
  const detail = t.library.freeGames.toastDetail;
  if (gifts.length === 1) return { title: g.toastOne(gifts[0].title, shopLabel(gifts[0].shop)), detail };
  const names = gifts.slice(0, 3).map((gift) => gift.title).join(", ");
  return { title: g.toastMany(gifts.length), detail: `${names}${gifts.length > 3 ? t.library.wishlist.salesMore(gifts.length - 3) : ""}. ${detail}` };
}
