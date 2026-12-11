/** Derives the single menu-card badge from database dish tags. */
import type { DishTag, MenuDish } from "@/data/catalog/menu-catalog";

export type DishBadgeTone = DishTag;

export interface DishBadge {
  readonly labelEn: string;
  readonly labelAr: string;
  readonly tone: DishBadgeTone;
}

const BADGE_BY_TAG: ReadonlyArray<{
  readonly tag: DishTag;
  readonly badge: DishBadge;
}> = [
  { tag: "signature", badge: { labelEn: "Bestseller", labelAr: "الأكثر طلبًا", tone: "signature" } },
  { tag: "spicy", badge: { labelEn: "Spicy", labelAr: "سبايسي", tone: "spicy" } },
  { tag: "charcoal", badge: { labelEn: "Charcoal", labelAr: "على الفحم", tone: "charcoal" } },
  { tag: "keto", badge: { labelEn: "Keto", labelAr: "كيتو", tone: "keto" } },
  { tag: "gluten-free", badge: { labelEn: "Gluten-Free", labelAr: "خالي الجلوتين", tone: "gluten-free" } },
  { tag: "vegetarian", badge: { labelEn: "Vegetarian", labelAr: "نباتي", tone: "vegetarian" } },
  { tag: "high-protein", badge: { labelEn: "High Protein", labelAr: "بروتين عالي", tone: "high-protein" } },
  { tag: "sharing", badge: { labelEn: "Sharing", labelAr: "للمشاركة", tone: "sharing" } },
];

export function getDishBadge(dish: Pick<MenuDish, "tags">): DishBadge | null {
  for (const { tag, badge } of BADGE_BY_TAG) {
    if (dish.tags.includes(tag)) {
      return badge;
    }
  }
  return null;
}
/** The label guests see for a tag, used by the admin dish editor so both match. */
export function getDishTagLabel(tag: DishTag, isAr: boolean): string {
  const entry = BADGE_BY_TAG.find((item) => item.tag === tag);
  if (!entry) {
    return tag;
  }
  return isAr ? entry.badge.labelAr : entry.badge.labelEn;
}
