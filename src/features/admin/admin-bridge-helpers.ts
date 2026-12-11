/** Data normalization helpers shared between live and local admin data bridges. */
import type { DishMutationPayload, FloorTableDoc } from "@/data/api";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type { FloorTableInfo } from "@/domain/contracts";
import type { AdminMutationResult } from "@/features/admin/AdminDataBridge";

export function mapLocalOccupiedTables(
  floorTables: ReadonlyArray<FloorTableInfo>,
): ReadonlyArray<FloorTableDoc> {
  return floorTables.flatMap((t) =>
    t.occupied
      ? [
          {
            number: t.number,
            seats: t.seats,
            shape: t.shape,
            zone: t.zone,
            x: t.x,
            y: t.y,
            adjacentTo: t.adjacentTo,
            occupied: true,
            openedAtMs: t.openedAtMs,
            activeDiners: t.activeDiners.map((d, idx) => ({
              slot: idx,
              name: d.name,
              avatarId: d.avatarId,
              avatarStyle: d.avatarStyle,
              avatarImageUrl: d.avatarImageUrl,
            })),
          },
        ]
      : [],
  );
}

export function normalizeDishSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function toLocalizedMutationError(
  error: unknown,
  fallbackEn: string,
  fallbackAr: string,
): AdminMutationResult {
  if (
    error &&
    typeof error === "object" &&
    "data" in error &&
    error.data &&
    typeof error.data === "object"
  ) {
    const data = error.data as {
      readonly messageEn?: string;
      readonly messageAr?: string;
    };
    if (data.messageEn || data.messageAr) {
      return {
        ok: false,
        errorEn: data.messageEn ?? fallbackEn,
        errorAr: data.messageAr ?? fallbackAr,
      };
    }
  }
  return { ok: false, errorEn: fallbackEn, errorAr: fallbackAr };
}

export function buildLocalDishFromPayload(
  dishId: string,
  slug: string,
  payload: DishMutationPayload,
  existing?: MenuDish,
): MenuDish {
  return {
    id: dishId,
    slug,
    category: payload.category,
    station: payload.station,
    nameEn: payload.nameEn,
    nameAr: payload.nameAr,
    descEn: payload.descEn,
    descAr: payload.descAr,
    pricePiasters: payload.pricePiasters,
    kcal: payload.kcal,
    specEn: payload.specEn,
    specAr: payload.specAr,
    image: payload.imageUrl,
    tags: payload.tags,
    allergensEn: payload.allergensEn,
    allergensAr: payload.allergensAr,
    requiredLabelEn: payload.requiredLabelEn,
    requiredLabelAr: payload.requiredLabelAr,
    requiredOptions: payload.requiredOptions,
    extras: payload.extras,
    soldOut:
      payload.soldOut !== undefined
        ? Boolean(payload.soldOut)
        : Boolean(existing?.soldOut),
    isArchived: Boolean(existing?.isArchived),
  };
}
