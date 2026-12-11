/** Required option and paid extra modifier editor inside the admin dish drawer. */
import { useAppAppearance } from "@/app/locale-context";
import { Add01Icon, AppIcon, Delete02Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DishTag, ModifierOption } from "@/data/catalog/menu-catalog";
import { cn } from "@/lib/utils";

/** Same order as the menu-card badge priority in dish-badges.ts. */
export const ALL_DISH_TAGS: ReadonlyArray<DishTag> = [
  "signature",
  "spicy",
  "charcoal",
  "keto",
  "gluten-free",
  "vegetarian",
  "high-protein",
  "sharing",
];

export const PRESET_DISH_IMAGES: ReadonlyArray<string> = [
  "/images/dish-smoked-smash.jpg",
  "/images/dish-truffle-swiss.jpg",
  "/images/dish-jalapeno-burger.jpg",
  "/images/dish-chicken-burger.jpg",
  "/images/dish-margherita-pizza.jpg",
  "/images/dish-hot-honey-pizza.jpg",
  "/images/dish-charcoal-kofta.jpg",
  "/images/dish-shish-tawook.jpg",
  "/images/dish-loaded-fries.jpg",
  "/images/dish-truffle-fries.jpg",
  "/images/dish-karkadeh-mint.jpg",
  "/images/dish-flat-white.jpg",
  "/images/dish-karak-chai.jpg",
  "/images/dish-hot-chocolate.jpg",
  "/images/dish-turnover-pie.jpg",
  "/images/dish-skillet-cookie.jpg",
  "/images/dish-basque-cheesecake.jpg",
  "/images/dish-cinnamon-knots.jpg",
];

export async function resizeDishImageToWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1000;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas_unavailable");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.84),
  );
  if (blob && blob.size > 0) {
    return blob;
  }
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.84),
  );
  if (!jpeg) {
    throw new Error("encode_failed");
  }
  return jpeg;
}

interface ModifierListEditorProps {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly minCount: number;
  readonly defaultDeltaPiasters: number;
  readonly options: ReadonlyArray<ModifierOption>;
  readonly onChange: (next: Array<ModifierOption>) => void;
  readonly headerSlot?: React.ReactNode;
}

export function ModifierListEditor({
  titleEn,
  titleAr,
  minCount,
  defaultDeltaPiasters,
  options,
  onChange,
  headerSlot,
}: ModifierListEditorProps) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div className="rounded-2xl bg-surface-tint p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-bold text-foreground">{isAr ? titleAr : titleEn}</span>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={() =>
            onChange([
              ...options,
              {
                id: `opt-${Date.now().toString(36)}-${options.length + 1}`,
                labelEn: minCount > 0 ? "Option" : "Extra",
                labelAr: minCount > 0 ? "اختيار" : "إضافة",
                deltaPiasters: defaultDeltaPiasters,
              },
            ])
          }
          className="h-7 rounded-full bg-raised px-2.5 text-xs font-bold text-foreground shadow-xs hover:bg-secondary"
        >
          <AppIcon icon={Add01Icon} size={12} />
          <span>{isAr ? "إضافة" : "Add"}</span>
        </Button>
      </div>
      {headerSlot}
      <div className="space-y-2">
        {options.map((opt, idx) => (
          <div key={`${opt.id}-${idx}`} className="grid grid-cols-12 gap-1.5">
            <Input
              value={opt.labelEn}
              onChange={(e) =>
                onChange(
                  options.map((o, i) =>
                    i === idx ? { ...o, labelEn: e.target.value } : o,
                  ),
                )
              }
              placeholder="EN"
              className="col-span-4 h-8 rounded-2xl bg-raised text-xs dark:ring-1 dark:ring-white/10"
            />
            <Input
              dir="rtl"
              value={opt.labelAr}
              onChange={(e) =>
                onChange(
                  options.map((o, i) =>
                    i === idx ? { ...o, labelAr: e.target.value } : o,
                  ),
                )
              }
              placeholder="AR"
              className="col-span-4 h-8 rounded-2xl bg-raised text-xs dark:ring-1 dark:ring-white/10"
            />
            <Input
              type="number"
              min={-5000}
              value={Math.round(opt.deltaPiasters / 100)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                const safeDelta = Number.isFinite(parsed)
                  ? Math.min(500_000, Math.max(-500_000, Math.round(parsed * 100)))
                  : 0;
                onChange(
                  options.map((o, i) =>
                    i === idx ? { ...o, deltaPiasters: safeDelta } : o,
                  ),
                );
              }}
              placeholder="+EGP"
              className="col-span-3 h-8 rounded-2xl bg-raised text-xs dark:ring-1 dark:ring-white/10"
            />
            <button
              type="button"
              disabled={options.length <= minCount}
              onClick={() => onChange(options.filter((_, i) => i !== idx))}
              className="col-span-1 flex items-center justify-center text-muted-foreground hover:text-destructive disabled:opacity-30"
            >
              <AppIcon icon={Delete02Icon} size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DishPhotoPicker({
  nameEn,
  previewSrc,
  imageUrl,
  imageStorageId,
  canUploadStorage,
  uploading,
  onSelectPreset,
  onFileSelected,
}: {
  readonly nameEn: string;
  readonly previewSrc: string;
  readonly imageUrl: string;
  readonly imageStorageId?: string;
  readonly canUploadStorage: boolean;
  readonly uploading: boolean;
  readonly onSelectPreset: (img: string) => void;
  readonly onFileSelected: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div className="rounded-2xl bg-surface-tint p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="font-bold text-foreground">
          {isAr ? "صورة الطبق" : "Dish Photo"}
        </span>
        {canUploadStorage ? (
          <label className="cursor-pointer rounded-full bg-raised px-3 py-1 text-xs font-bold text-foreground shadow-xs transition-colors hover:bg-secondary">
            <span>
              {uploading
                ? isAr
                  ? "جاري الرفع..."
                  : "Uploading..."
                : isAr
                  ? "رفع صورة (WebP/JPG)"
                  : "Upload Photo"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onFileSelected}
            />
          </label>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <img
          src={previewSrc}
          alt={nameEn || "Preview"}
          className="size-16 shrink-0 rounded-xl object-cover shadow-xs"
        />
        <div className="flex flex-wrap gap-1.5">
          {PRESET_DISH_IMAGES.map((img) => {
            const selected = !imageStorageId && imageUrl === img;
            return (
              <button
                key={img}
                type="button"
                onClick={() => onSelectPreset(img)}
                className={cn(
                  "size-11 overflow-hidden rounded-full ring-2 ring-transparent transition-transform",
                  selected
                    ? "scale-105 ring-primary"
                    : "opacity-75 hover:opacity-100",
                )}
              >
                <img src={img} alt="" className="size-full object-cover" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
