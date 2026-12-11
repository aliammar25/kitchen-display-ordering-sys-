/** Idempotent menu catalog sync helpers for updating default dish metadata during seeding. */
import type { DEFAULT_MENU_SEED } from "./defaultMenuSeed";

const STALE_PLACEHOLDER_IMAGE_BY_DISH = new Map<string, string>([
  ["skillet-chocolate-cookie", "/images/dish-turnover-pie.jpg"],
  ["burnt-basque-cheesecake", "/images/dish-turnover-pie.jpg"],
  ["sourdough-cinnamon-knots", "/images/dish-turnover-pie.jpg"],
  ["smoked-cinnamon-karak", "/images/dish-flat-white.jpg"],
  ["spiced-dark-hot-chocolate", "/images/dish-turkish-coffee.jpg"],
]);

const LEGACY_ARABIC_COPY_RE =
  /فرن حجر|فرن حجري|الفرن الحجري|حديد زهر|فطيرة مقرمشة سخنة|كوكيز طاسة ساخن|تشيزكيك محمصة|عقد قرفة وسكر/;
const LEGACY_ENGLISH_COPY_RE = /stone[ -]?oven|stone[ -]?deck|stone[ -]?baked/i;

export interface ExistingMenuSeedTarget {
  readonly dishId: string;
  readonly category: string;
  readonly imageUrl: string;
  readonly nameAr: string;
  readonly descEn: string;
  readonly descAr: string;
  readonly specEn: string;
  readonly specAr: string;
  readonly requiredOptions: ReadonlyArray<{
    readonly id: string;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly deltaPiasters: number;
  }>;
}

/**
 * Computes field-level safe patches for an existing seeded dish row without
 * overwriting custom admin-authored copy, pricing, or modifiers.
 */
export function buildSafeMenuSeedUpdates(
  existing: ExistingMenuSeedTarget,
  seed: (typeof DEFAULT_MENU_SEED)[number],
) {
  const patchCategory =
    existing.dishId === "hot-crispy-pie" &&
    existing.category === "drinks-hot-pies" &&
    seed.category === "desserts";
  const staleImage = STALE_PLACEHOLDER_IMAGE_BY_DISH.get(existing.dishId);
  const patchImageUrl =
    staleImage !== undefined &&
    existing.imageUrl === staleImage &&
    seed.imageUrl !== existing.imageUrl;
  const patchNameAr =
    LEGACY_ARABIC_COPY_RE.test(existing.nameAr) && existing.nameAr !== seed.nameAr;
  const patchDescEn =
    LEGACY_ENGLISH_COPY_RE.test(existing.descEn) && existing.descEn !== seed.descEn;
  const patchDescAr =
    LEGACY_ARABIC_COPY_RE.test(existing.descAr) && existing.descAr !== seed.descAr;
  const patchSpecEn =
    LEGACY_ENGLISH_COPY_RE.test(existing.specEn) && existing.specEn !== seed.specEn;
  const patchSpecAr =
    LEGACY_ARABIC_COPY_RE.test(existing.specAr) && existing.specAr !== seed.specAr;
  const patchCrustOption = existing.requiredOptions.some(
    (o) =>
      o.labelAr === "عجينة فرن حجري 48 ساعة" ||
      LEGACY_ENGLISH_COPY_RE.test(o.labelEn),
  );
  return {
    patchCategory,
    patchImageUrl,
    patchNameAr,
    patchDescEn,
    patchDescAr,
    patchSpecEn,
    patchSpecAr,
    patchCrustOption,
    anyChange:
      patchCategory ||
      patchImageUrl ||
      patchNameAr ||
      patchDescEn ||
      patchDescAr ||
      patchSpecEn ||
      patchSpecAr ||
      patchCrustOption,
  };
}
