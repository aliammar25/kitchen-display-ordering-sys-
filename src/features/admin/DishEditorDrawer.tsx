/** Bilingual menu dish creation/editing drawer with direct Convex Blob image upload. */
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { Alert02Icon, AppIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import type { DishMutationPayload } from "@/data/api";
import {
  MENU_CATEGORIES,
  type DishCategoryId,
  type DishStation,
  type DishTag,
  type MenuDish,
  type ModifierOption,
} from "@/data/catalog/menu-catalog";
import type { AdminMutationResult } from "@/features/admin/AdminDataBridge";
import {
  ALL_DISH_TAGS,
  DishPhotoPicker,
  ModifierListEditor,
  resizeDishImageToWebp,
} from "@/features/admin/DishEditorModifiers";
import { cn } from "@/lib/utils";
import { getDishTagLabel } from "@/features/menu/dish-badges";

const STATIONS: ReadonlyArray<{
  readonly id: DishStation;
  readonly en: string;
  readonly ar: string;
}> = [
  { id: "cast-iron", en: "Cast Iron", ar: "الجريل" },
  { id: "stone-oven", en: "Oven", ar: "الفرن" },
  { id: "oak-charcoal", en: "Oak Charcoal", ar: "الفحم" },
  { id: "bar", en: "Bar & Drinks", ar: "البار" },
];

interface DishEditorDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly editingDish: MenuDish | null;
  readonly canUploadStorage: boolean;
  readonly onUploadImage: (blob: Blob) => Promise<string | null>;
  readonly onSave: (
    editingDishId: string | null,
    payload: DishMutationPayload,
    clearUploadedImage?: boolean,
  ) => Promise<AdminMutationResult>;
}

export function DishEditorDrawer(props: DishEditorDrawerProps) {
  const { dir } = useAppAppearance();
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side={dir === "rtl" ? "left" : "right"}
        className="flex flex-col gap-0 overflow-hidden rounded-[28px] p-0 sm:rounded-[32px] data-[side=left]:w-full data-[side=right]:w-full sm:data-[side=left]:max-w-xl sm:data-[side=right]:max-w-xl"
      >
        {props.open ? (
          <DishEditorForm
            key={props.editingDish?.id ?? "new-dish"}
            {...props}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function DishEditorForm({
  onOpenChange,
  editingDish,
  canUploadStorage,
  onUploadImage,
  onSave,
}: DishEditorDrawerProps) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const isEdit = editingDish !== null;

  const [nameEn, setNameEn] = useState(editingDish?.nameEn ?? "");
  const [nameAr, setNameAr] = useState(editingDish?.nameAr ?? "");
  const [slug, setSlug] = useState(editingDish?.slug ?? "");
  const [category, setCategory] = useState<DishCategoryId>(
    editingDish?.category ?? "smash-burgers",
  );
  const [station, setStation] = useState<DishStation>(
    editingDish?.station ?? "cast-iron",
  );
  const [priceEgp, setPriceEgp] = useState(
    editingDish ? String(editingDish.pricePiasters / 100) : "250",
  );
  const [kcal, setKcal] = useState(String(editingDish?.kcal ?? 650));
  const [specEn, setSpecEn] = useState(editingDish?.specEn ?? "200g · Fresh");
  const [specAr, setSpecAr] = useState(editingDish?.specAr ?? "200 جم · طازج");
  const [descEn, setDescEn] = useState(editingDish?.descEn ?? "");
  const [descAr, setDescAr] = useState(editingDish?.descAr ?? "");
  const [imageUrl, setImageUrl] = useState(
    editingDish?.image.startsWith("/images/")
      ? editingDish.image
      : "/images/dish-smoked-smash.jpg",
  );
  const [imageStorageId, setImageStorageId] = useState<string | undefined>(
    editingDish?.imageStorageId,
  );
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const [clearUploadedImage, setClearUploadedImage] = useState(false);
  const [previewSrc, setPreviewSrc] = useState(
    editingDish?.image ?? "/images/dish-smoked-smash.jpg",
  );
  const [tags, setTags] = useState<Array<DishTag>>(
    editingDish ? [...editingDish.tags] : ["signature"],
  );
  const [allergensEnText, setAllergensEnText] = useState(
    editingDish?.allergensEn.join(", ") ?? "Gluten, Dairy",
  );
  const [allergensArText, setAllergensArText] = useState(
    editingDish?.allergensAr.join(", ") ?? "جلوتين, ألبان",
  );
  const [requiredLabelEn, setRequiredLabelEn] = useState(
    editingDish?.requiredLabelEn ?? "Style",
  );
  const [requiredLabelAr, setRequiredLabelAr] = useState(
    editingDish?.requiredLabelAr ?? "الاختيار",
  );
  const [requiredOptions, setRequiredOptions] = useState<Array<ModifierOption>>(
    editingDish && editingDish.requiredOptions.length > 0
      ? [...editingDish.requiredOptions]
      : [{ id: "standard", labelEn: "Standard", labelAr: "عادي", deltaPiasters: 0 }],
  );
  const [extras, setExtras] = useState<Array<ModifierOption>>(
    editingDish ? [...editingDish.extras] : [],
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    if (
      file.type === "image/svg+xml" ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      setFormError(
        isAr
          ? "مسموح فقط بصور JPG أو PNG أو WebP (غير مسموح بـ SVG)."
          : "Only JPG, PNG, or WebP photos are allowed (SVG is blocked).",
      );
      return;
    }
    setUploading(true);
    setFormError(null);
    try {
      const webpBlob = await resizeDishImageToWebp(file);
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(webpBlob);
      blobUrlRef.current = objectUrl;
      setPendingBlob(webpBlob);
      setClearUploadedImage(false);
      setPreviewSrc(objectUrl);
    } catch {
      setFormError(isAr ? "تعذر معالجة الصورة." : "Could not process photo.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const parsedPrice = Math.round(Number(priceEgp) * 100);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 500) {
      setFormError(
        isAr
          ? "أدخل سعر صحيح بالجنيه (5 ج.م على الأقل)."
          : "Enter a valid EGP price (min 5 EGP).",
      );
      return;
    }
    if (requiredOptions.length === 0) {
      setFormError(
        isAr ? "أضف اختيار أساسي واحد على الأقل." : "At least 1 required option is needed.",
      );
      return;
    }

    setSaving(true);
    try {
      let resolvedStorageId = imageStorageId;
      if (pendingBlob) {
        setUploading(true);
        try {
          const uploadedId = await onUploadImage(pendingBlob);
          if (!uploadedId) {
            setFormError(
              isAr ? "تعذر رفع الصورة حاليا." : "Could not upload image.",
            );
            return;
          }
          resolvedStorageId = uploadedId;
          setImageStorageId(uploadedId);
          setPendingBlob(null);
        } finally {
          setUploading(false);
        }
      }

      const res = await onSave(
        editingDish?.id ?? null,
        {
          slug: slug.trim() || nameEn.trim(),
          category,
          station,
          nameEn: nameEn.trim(),
          nameAr: nameAr.trim(),
          descEn: descEn.trim(),
          descAr: descAr.trim(),
          pricePiasters: parsedPrice,
          kcal: Math.max(0, Math.round(Number(kcal) || 0)),
          specEn: specEn.trim(),
          specAr: specAr.trim(),
          imageUrl,
          imageStorageId: resolvedStorageId,
          tags,
          allergensEn: allergensEnText.split(/[,،]/).map((s) => s.trim()).filter(Boolean),
          allergensAr: allergensArText.split(/[,،]/).map((s) => s.trim()).filter(Boolean),
          requiredLabelEn: requiredLabelEn.trim() || "Style",
          requiredLabelAr: requiredLabelAr.trim() || "الاختيار",
          requiredOptions,
          extras,
        },
        clearUploadedImage,
      );
      if (!res.ok) {
        setFormError(isAr ? res.errorAr : res.errorEn);
        return;
      }
      toast.add({
        type: "success",
        title: isEdit
          ? isAr ? "تم تحديث الطبق" : "Dish updated"
          : isAr ? "تمت إضافة الطبق للمنيو" : "Dish added to live menu",
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex h-full flex-col overflow-hidden rounded-[28px] sm:rounded-[32px]"
    >
      <SheetHeader className="px-5 pt-5 pb-3 pe-14">
        <SheetTitle>
          {isEdit
            ? isAr ? `تعديل: ${editingDish.nameAr}` : `Edit: ${editingDish.nameEn}`
            : isAr ? "إضافة طبق جديد للمنيو" : "Add New Dish"}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {isAr
            ? "تعديل تفاصيل وأسعار وخيارات الطبق."
            : "Edit dish details, pricing, and options."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-3 text-xs">
        {formError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl bg-destructive/10 px-3 py-2 font-bold text-destructive"
          >
            <AppIcon icon={Alert02Icon} size={14} className="shrink-0" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 font-bold">
            <span>Name (English) *</span>
            <Input required value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Double Smash" className="h-9 rounded-2xl" />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>الاسم (بالعربي) *</span>
            <Input required dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} placeholder="دبل سماش" className="h-9 rounded-2xl" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 font-bold">
            <span>{isAr ? "السعر (ج.م) *" : "Price (EGP) *"}</span>
            <Input required type="number" min={5} max={20_000} step="1" value={priceEgp} onChange={(e) => setPriceEgp(e.target.value)} className="h-9 rounded-2xl" />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>{isAr ? "السعرات" : "Calories"}</span>
            <Input type="number" min={0} max={5000} value={kcal} onChange={(e) => setKcal(e.target.value)} className="h-9 rounded-2xl" />
          </label>
          <label className="col-span-2 flex flex-col gap-1 font-bold sm:col-span-1">
            <span>Slug</span>
            <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="auto-from-name" className="h-9 rounded-2xl" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 font-bold">
            <span>{isAr ? "القسم" : "Category"}</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as DishCategoryId)} className="h-9 rounded-2xl border border-input bg-background px-2.5 text-xs">
              {MENU_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{isAr ? c.labelAr : c.labelEn}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>{isAr ? "محطة المطبخ" : "KDS Station"}</span>
            <select value={station} onChange={(e) => setStation(e.target.value as DishStation)} className="h-9 rounded-2xl border border-input bg-background px-2.5 text-xs">
              {STATIONS.map((s) => (
                <option key={s.id} value={s.id}>{isAr ? s.ar : s.en}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 font-bold">
            <span>Description (EN)</span>
            <Textarea rows={2} value={descEn} onChange={(e) => setDescEn(e.target.value)} className="rounded-2xl text-xs" />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>الوصف (AR)</span>
            <Textarea rows={2} dir="rtl" value={descAr} onChange={(e) => setDescAr(e.target.value)} className="rounded-2xl text-xs" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 font-bold">
            <span>Spec (EN)</span>
            <Input value={specEn} onChange={(e) => setSpecEn(e.target.value)} className="h-9 rounded-2xl" />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>المواصفات (AR)</span>
            <Input dir="rtl" value={specAr} onChange={(e) => setSpecAr(e.target.value)} className="h-9 rounded-2xl" />
          </label>
        </div>

        <DishPhotoPicker
          nameEn={nameEn}
          previewSrc={previewSrc}
          imageUrl={imageUrl}
          imageStorageId={imageStorageId ?? (pendingBlob ? "__pending__" : undefined)}
          canUploadStorage={canUploadStorage}
          uploading={uploading}
          onSelectPreset={(img) => {
            if (blobUrlRef.current) {
              URL.revokeObjectURL(blobUrlRef.current);
              blobUrlRef.current = null;
            }
            setPendingBlob(null);
            setImageUrl(img);
            setImageStorageId(undefined);
            setClearUploadedImage(true);
            setPreviewSrc(img);
          }}
          onFileSelected={(e) => void handleFileChange(e)}
        />

        <div className="flex flex-col gap-1.5">
          <span className="font-bold text-foreground">{isAr ? "الوسوم" : "Tags"}</span>
          <span className="text-muted-foreground">
            {isAr
              ? "الضيف بيشوف شارة واحدة على كارت الطبق: أول وسم مختار من الترتيب ده."
              : "Guests see one badge on the dish card: the first selected tag in this order."}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ALL_DISH_TAGS.map((tag) => {
              const active = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                    )
                  }
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs font-bold transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface-tint text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  {getDishTagLabel(tag, isAr)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 font-bold">
            <span>Allergens (EN, comma)</span>
            <Input value={allergensEnText} onChange={(e) => setAllergensEnText(e.target.value)} className="h-9 rounded-2xl" />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            <span>مسببات الحساسية (AR)</span>
            <Input dir="rtl" value={allergensArText} onChange={(e) => setAllergensArText(e.target.value)} className="h-9 rounded-2xl" />
          </label>
        </div>

        <ModifierListEditor
          titleEn="Required Options (min 1)"
          titleAr="الاختيارات الأساسية (مطلوب 1+)"
          minCount={1}
          defaultDeltaPiasters={0}
          options={requiredOptions}
          onChange={setRequiredOptions}
          headerSlot={
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Input value={requiredLabelEn} onChange={(e) => setRequiredLabelEn(e.target.value)} placeholder="Group label (EN)" className="h-8 rounded-2xl bg-card text-xs" />
              <Input dir="rtl" value={requiredLabelAr} onChange={(e) => setRequiredLabelAr(e.target.value)} placeholder="عنوان المجموعة (AR)" className="h-8 rounded-2xl bg-card text-xs" />
            </div>
          }
        />

        <ModifierListEditor
          titleEn="Optional Extras"
          titleAr="الإضافات الاختيارية"
          minCount={0}
          defaultDeltaPiasters={3000}
          options={extras}
          onChange={setExtras}
        />
      </div>

      <SheetFooter className="bg-surface-tint/70 px-5 py-3.5">
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="rounded-full bg-card font-bold hover:bg-secondary">
          {isAr ? "إلغاء" : "Cancel"}
        </Button>
        <Button type="submit" disabled={saving || uploading} className="rounded-full px-6 font-bold">
          {saving ? (isAr ? "جاري الحفظ..." : "Saving...") : isEdit ? (isAr ? "حفظ التعديلات" : "Save Changes") : isAr ? "إضافة الطبق" : "Create Dish"}
        </Button>
      </SheetFooter>
    </form>
  );
}
