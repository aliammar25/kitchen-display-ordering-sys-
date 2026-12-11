/** Dish detail and modifier customizer drawer for adding customized items to the table bag. */
import { useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  Add01Icon,
  Alert02Icon,
  AppIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  FireIcon,
  MinusSignIcon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { FavoriteDishButton } from "@/components/shared/FavoriteDishButton";
import { ShareDishButton } from "@/features/menu/ShareDishButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerTitle } from "@/components/ui/drawer";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import type { DishStation, MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface DishCustomizerDrawerProps {
  readonly dish: MenuDish | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

const STATION_LABELS: Record<DishStation, { readonly en: string; readonly ar: string }> = {
  "cast-iron": { en: "Smash Grill", ar: "قسم السماش" },
  "stone-oven": { en: "Oven", ar: "الفرن" },
  "oak-charcoal": { en: "Charcoal Grill", ar: "مشويات على الفحم" },
  bar: { en: "Craft Bar", ar: "بار المشروبات" },
};

function getProvenanceCopy(dish: MenuDish, isAr: boolean): string {
  if (dish.category === "stone-deck-pizza") {
    return isAr
      ? "عجينة متخمرة 48 ساعة وإضافات حلال 100%، بتتخبز بالطلب"
      : "48-hour sourdough and 100% halal toppings, baked fresh to order";
  }
  if (dish.category === "drinks-hot-pies" || dish.category === "hot-drinks" || dish.category === "desserts") {
    return isAr ? "بيتحضر بالطلب في المطبخ والبار" : "Prepared fresh to order at our hearth bar & kitchen";
  }
  if (dish.tags.includes("vegetarian")) {
    return isAr
      ? "مكونات مختارة بتتجهز بالطلب"
      : "Fresh kitchen ingredients, prepared to order";
  }
  if (dish.id.includes("chicken") || dish.id.includes("shish-tawook")) {
    return isAr
      ? "دواجن مصرية حلال 100%، بتتجهز بالطلب"
      : "100% Halal Egyptian poultry, cooked to order";
  }
  return isAr
    ? "لحم مصري حلال 100%، بيتجهز بالطلب"
    : "100% Halal Egyptian prime beef, cooked to order";
}

function DishCustomizerBody({
  dish,
  onClose,
}: {
  readonly dish: MenuDish;
  readonly onClose: () => void;
}) {
  const { locale } = useAppAppearance();
  const { addToCart, session, account, soldOutIds } = useKraveStore();
  const isAr = locale === "ar";
  const isSoldOut = soldOutIds.includes(dish.id);

  const savedDietaryNote = account?.dietaryNote?.trim() ?? "";

  const needsExplicitChoice = dish.requiredOptions.length > 1;
  const [selectedRequiredId, setSelectedRequiredId] = useState<string>(
    needsExplicitChoice ? "" : (dish.requiredOptions[0]?.id ?? ""),
  );
  const [selectedExtraIds, setSelectedExtraIds] = useState<Array<string>>([]);
  const [note, setNote] = useState("");
  const [attachSavedDietary, setAttachSavedDietary] = useState<boolean>(
    () => savedDietaryNote.length > 0,
  );
  const [quantity, setQuantity] = useState(1);
  const [showRequiredError, setShowRequiredError] = useState(false);

  const requiredScope = useRef<HTMLDivElement>(null);

  const selectedRequired = dish.requiredOptions.find(
    (option) => option.id === selectedRequiredId,
  );
  const isReadyToAdd =
    dish.requiredOptions.length === 0 || Boolean(selectedRequired);

  const selectedExtras = dish.extras.filter((extra) =>
    selectedExtraIds.includes(extra.id),
  );

  const extrasUnitPiasters = selectedExtras.reduce(
    (sum, extra) => sum + extra.deltaPiasters,
    0,
  );
  const unitPiasters = Math.max(
    0,
    dish.pricePiasters +
      (selectedRequired?.deltaPiasters ?? 0) +
      extrasUnitPiasters,
  );
  const totalPiasters = unitPiasters * quantity;

  const toggleExtra = (extraId: string, checked: boolean) => {
    setSelectedExtraIds((prev) => {
      if (checked) {
        return prev.includes(extraId) ? prev : [...prev, extraId];
      }
      return prev.filter((id) => id !== extraId);
    });
  };

  const handleAdd = () => {
    if (isSoldOut) {
      toast.add({ type: "error", title: isAr ? "هذا الصنف غير متاح حالياً" : "Currently sold out" });
      return;
    }
    const resolvedRequired = selectedRequired ?? {
      id: "standard",
      labelEn: "Standard",
      labelAr: "عادي",
      deltaPiasters: 0,
    };
    if (!isReadyToAdd) {
      setShowRequiredError(true);
      const sectionNode = requiredScope.current;
      sectionNode?.scrollIntoView({
        behavior: "auto",
        block: "center",
      });
      return;
    }

    const trimmedCustom = note.trim();
    const shouldPrependDietary =
      attachSavedDietary &&
      savedDietaryNote.length > 0 &&
      !trimmedCustom.toLowerCase().includes(savedDietaryNote.toLowerCase());
    const finalNote = shouldPrependDietary
      ? trimmedCustom
        ? `${savedDietaryNote}, ${trimmedCustom}`
        : savedDietaryNote
      : trimmedCustom;

    addToCart({
      dishId: dish.id,
      requiredOption: resolvedRequired,
      extras: selectedExtras,
      note: finalNote,
      quantity,
      ownerName: session.guestName || account?.name || undefined,
    });
    toast.add({
      type: "success",
      title: isAr
        ? `تمت إضافة ${quantity}× ${dish.nameAr}`
        : `Added ${quantity}× ${dish.nameEn}`,
      description: formatEgp(totalPiasters, locale),
    });
    onClose();
  };

  const stationMeta = STATION_LABELS[dish.station];
  const provenanceLine = getProvenanceCopy(dish, isAr);
  const allergens = (isAr ? dish.allergensAr : dish.allergensEn).filter(
    (a) => a !== "None" && a !== "لا يوجد",
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Inside Frosted Circular Close on <lg; Clean Outside Close ONLY at lg: */}
      <DrawerClose
        render={
          <button
            type="button"
            aria-label={isAr ? "إغلاق" : "Close"}
            className="absolute top-3 end-3 z-20 flex size-9 items-center justify-center rounded-full border border-border/80 bg-card/90 text-foreground shadow-lg backdrop-blur-md transition-[scale,background-color] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card active:scale-[0.96] motion-reduce:active:scale-100 lg:-end-14 lg:top-1 lg:size-11 lg:border-border lg:bg-card/95 lg:shadow-xl"
          />
        }
      >
        <AppIcon icon={Cancel01Icon} size={18} className="lg:size-5" />
      </DrawerClose>

      {/* Unified Mobile Scroll Above Sticky Footer; Split-Column Scroll at md+ */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-card md:grid md:grid-cols-[0.95fr_1.15fr] md:grid-rows-[minmax(0,1fr)_auto] md:rounded-[32px]">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:contents">
          {/* Left Showcase Column */}
          <div className="flex flex-col justify-between bg-surface-tint md:col-start-1 md:row-span-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain">
            <div className="relative shrink-0 overflow-hidden">
              <DishImage
                src={dish.image}
                alt={isAr ? dish.nameAr : dish.nameEn}
                loading="eager"
                outlined={false}
                className="aspect-[16/10] max-h-48 w-full md:aspect-[4/3] md:max-h-60"
              />
              <div className="absolute start-3.5 top-3.5 flex items-center gap-1.5">
                <FavoriteDishButton
                  dishId={dish.id}
                  dishNameEn={dish.nameEn}
                  dishNameAr={dish.nameAr}
                />
                <ShareDishButton
                  dishSlug={dish.slug}
                  dishNameEn={dish.nameEn}
                  dishNameAr={dish.nameAr}
                />
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-4 p-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <DrawerTitle className="text-start text-xl font-bold tracking-tight text-foreground">
                    {isAr ? dish.nameAr : dish.nameEn}
                  </DrawerTitle>
                  <bdi
                    dir="ltr"
                    className="shrink-0 text-base font-bold text-primary-ink tabular-price md:hidden"
                  >
                    {formatEgp(dish.pricePiasters, locale)}
                  </bdi>
                </div>
                <DrawerDescription className="text-start text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {isAr ? dish.descAr : dish.descEn}
                </DrawerDescription>

                {/* Subtle Halal & Craft Provenance Line */}
                <p className="inline-flex items-center gap-1.5 text-xs font-normal text-foreground/80">
                  <AppIcon
                    icon={CheckmarkCircle02Icon}
                    size={13}
                    className="shrink-0 text-status-ready dark:text-status-ready"
                  />
                  <span>{provenanceLine}</span>
                </p>

                {/* Inline Station, Spec & Allergen Metadata */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-bold text-primary-ink">
                    <AppIcon icon={FireIcon} size={13} />
                    <span>{isAr ? stationMeta.ar : stationMeta.en}</span>
                  </span>
                  <span aria-hidden="true" className="text-muted-foreground/40">
                    ·
                  </span>
                  <span className="font-normal text-foreground/85">
                    {isAr ? dish.specAr : dish.specEn}
                  </span>
                </div>
                {allergens.length > 0 ? (
                  <p className="text-xs font-normal text-primary-ink dark:text-primary">
                    <span className="font-bold">
                      {isAr ? "يحتوي على: " : "Contains: "}
                    </span>
                    {allergens.join(isAr ? "، " : ", ")}
                  </p>
                ) : null}
              </div>

              {/* Desktop Live Price Breakdown */}
              <div className="hidden flex-col gap-1.5 pt-3 text-xs md:flex">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>{isAr ? "السعر الأساسي" : "Base dish"}</span>
                  <bdi dir="ltr" className="font-normal tabular-price">
                    {formatEgp(dish.pricePiasters, locale)}
                  </bdi>
                </div>
                {selectedRequired && selectedRequired.deltaPiasters > 0 ? (
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      {isAr
                        ? selectedRequired.labelAr
                        : selectedRequired.labelEn}
                    </span>
                    <bdi
                      dir="ltr"
                      className="font-normal tabular-price"
                    >
                      +{formatEgp(selectedRequired.deltaPiasters, locale)}
                    </bdi>
                  </div>
                ) : null}
                {extrasUnitPiasters > 0 ? (
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      {isAr
                        ? `إضافات (${selectedExtras.length})`
                        : `Extras (${selectedExtras.length})`}
                    </span>
                    <bdi
                      dir="ltr"
                      className="font-normal tabular-price"
                    >
                      +{formatEgp(extrasUnitPiasters, locale)}
                    </bdi>
                  </div>
                ) : null}
                <div className="mt-1.5 flex items-center justify-between pt-1.5 text-sm font-bold text-foreground">
                  <span>
                    {isAr ? `الإجمالي (${quantity}×)` : `Total (${quantity}×)`}
                  </span>
                  <bdi dir="ltr" className="tabular-price">
                    {formatEgp(totalPiasters, locale)}
                  </bdi>
                </div>
              </div>
            </div>
          </div>

          {/* Right Configurator Options */}
          <div className="bg-card p-5 md:col-start-2 md:row-start-1 md:max-h-[58dvh] md:min-h-0 md:overflow-y-auto md:overscroll-contain">
            <div className="flex flex-col gap-5">
              {/* Required Options Group (stable DOM, imperative useAnimate shake) */}
              {dish.requiredOptions.length > 0 ? (
                <div
                  ref={requiredScope}
                  className={cn(
                    "flex flex-col gap-2.5 rounded-2xl transition-colors duration-150",
                    showRequiredError &&
                      !isReadyToAdd &&
                      "bg-destructive/5 p-3 ring-2 ring-destructive/55",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 md:pe-11 lg:pe-0">
                    <span
                      id={`req-label-${dish.id}`}
                      className="text-xs font-bold tracking-tight text-foreground"
                    >
                      {isAr ? dish.requiredLabelAr : dish.requiredLabelEn}
                    </span>
                    {showRequiredError && !isReadyToAdd ? (
                      <span className="rounded-full bg-destructive/12 px-2.5 py-0.5 text-xs font-bold text-destructive">
                        {isAr ? "إجباري" : "Required"}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "text-xs font-bold",
                          isReadyToAdd
                            ? "text-status-ready"
                            : "text-primary-ink",
                        )}
                      >
                        {isReadyToAdd
                          ? isAr
                            ? "تم الاختيار"
                            : "Selected"
                          : isAr
                            ? "إجباري"
                            : "Required"}
                      </span>
                    )}
                  </div>

                  {showRequiredError && !isReadyToAdd ? (
                    <p
                      id={`req-error-${dish.id}`}
                      role="alert"
                      className="inline-flex items-center gap-1.5 text-xs font-normal text-destructive"
                    >
                      <AppIcon icon={Alert02Icon} size={14} />
                      <span>
                        {isAr
                          ? "اختار واحد من الاختيارات دي الأول"
                          : "Pick one option below before adding"}
                      </span>
                    </p>
                  ) : null}

                  <RadioGroup
                    aria-labelledby={`req-label-${dish.id}`}
                    aria-invalid={(showRequiredError && !isReadyToAdd) || undefined}
                    aria-describedby={
                      showRequiredError && !isReadyToAdd
                        ? `req-error-${dish.id}`
                        : undefined
                    }
                    value={selectedRequiredId}
                    onValueChange={(value) => {
                      if (typeof value === "string") {
                        setSelectedRequiredId(value);
                        setShowRequiredError(false);
                      }
                    }}
                    className="gap-2"
                  >
                    {dish.requiredOptions.map((option) => {
                      const inputId = `req-${dish.id}-${option.id}`;
                      const checked = selectedRequiredId === option.id;
                      return (
                        <label
                          key={option.id}
                          htmlFor={inputId}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-[background-color,box-shadow] duration-150",
                            checked
                              ? "bg-primary/10 ring-2 ring-primary"
                              : "bg-surface-tint/80 hover:bg-secondary/75",
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <RadioGroupItem id={inputId} value={option.id} />
                            <span className="font-normal text-foreground">
                              {isAr ? option.labelAr : option.labelEn}
                            </span>
                          </span>
                          {option.deltaPiasters > 0 ? (
                            <bdi
                              dir="ltr"
                              className="text-xs font-bold text-muted-foreground tabular-price"
                            >
                              +{formatEgp(option.deltaPiasters, locale)}
                            </bdi>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {isAr ? "شامل" : "Included"}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </RadioGroup>
                </div>
              ) : null}

              {/* Optional Extras */}
              {dish.extras.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2",
                      dish.requiredOptions.length === 0 && "md:pe-11 lg:pe-0",
                    )}
                  >
                    <span className="text-xs font-bold tracking-tight text-foreground">
                      {isAr ? "إضافات اختيارية" : "Extra Toppings"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {isAr ? "اختياري" : "Optional"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {dish.extras.map((extra) => {
                      const inputId = `ext-${dish.id}-${extra.id}`;
                      const checked = selectedExtraIds.includes(extra.id);
                      return (
                        <label
                          key={extra.id}
                          htmlFor={inputId}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-[background-color,box-shadow] duration-150",
                            checked
                              ? "bg-primary/10 ring-2 ring-primary"
                              : "bg-surface-tint/80 hover:bg-secondary/75",
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Checkbox
                              id={inputId}
                              checked={checked}
                              onCheckedChange={(next) =>
                                toggleExtra(extra.id, next === true)
                              }
                            />
                            <span className="font-normal text-foreground">
                              {isAr ? extra.labelAr : extra.labelEn}
                            </span>
                          </span>
                          <bdi
                            dir="ltr"
                            className="text-xs font-bold text-muted-foreground tabular-price"
                          >
                            +{formatEgp(extra.deltaPiasters, locale)}
                          </bdi>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Auto-Surfaced Saved Member Dietary / Allergy Profile */}
              {savedDietaryNote ? (
                <label
                  htmlFor={`saved-dietary-${dish.id}`}
                  className={cn(
                    "flex cursor-pointer items-start justify-between gap-3 rounded-2xl px-3.5 py-3 text-xs transition-[background-color,box-shadow] duration-150",
                    attachSavedDietary
                      ? "bg-primary/10 text-primary-ink ring-2 ring-primary/60 dark:text-primary"
                      : "bg-surface-tint/80 text-muted-foreground hover:bg-secondary/70",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AppIcon
                      icon={Alert02Icon}
                      size={15}
                      className="mt-0.5 shrink-0 text-primary-ink dark:text-primary"
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-bold text-foreground">
                        {isAr
                          ? "ملاحظة الحساسية المحفوظة في حسابك"
                          : "Saved allergy note on your account"}
                      </span>
                      <span className="[overflow-wrap:anywhere] text-xs">
                        {savedDietaryNote}
                      </span>
                    </div>
                  </div>
                  <Checkbox
                    id={`saved-dietary-${dish.id}`}
                    checked={attachSavedDietary}
                    onCheckedChange={(next) =>
                      setAttachSavedDietary(next === true)
                    }
                    className="mt-0.5 shrink-0"
                  />
                </label>
              ) : null}

              {/* Kitchen Note */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`note-${dish.id}`}
                    className="text-xs font-bold tracking-tight text-foreground"
                  >
                    {isAr ? "ملاحظة للمطبخ" : "Kitchen Note"}
                  </label>
                  {note.length >= 100 ? (
                    <span className="text-xs text-muted-foreground tabular-price">
                      {note.length}/160
                    </span>
                  ) : null}
                </div>
                <Textarea
                  id={`note-${dish.id}`}
                  value={note}
                  maxLength={160}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={
                    isAr
                      ? "مثال: بدون بصل أو الصوص على جنب"
                      : "e.g. Sauce on the side, extra crisp"
                  }
                  className="min-h-14 rounded-2xl border-transparent bg-surface-tint/80 text-base shadow-none focus-visible:border-primary/40 sm:text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer (always pinned at bottom on mobile and right column on desktop) */}
        <DrawerFooter className="shrink-0 border-t border-border/60 bg-card px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:px-5 md:col-start-2 md:row-start-2">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div
              role="group"
              aria-label={isAr ? "الكمية" : "Quantity"}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-full bg-secondary/75 p-1"
            >
              <button
                type="button"
                disabled={isSoldOut || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label={isAr ? "تقليل الكمية" : "Decrease quantity"}
                className="flex size-9 items-center justify-center rounded-full bg-card text-foreground transition-colors duration-150 hover:bg-card/80 active:scale-[0.96] disabled:opacity-40"
              >
                <AppIcon icon={MinusSignIcon} size={15} />
              </button>
              <div
                aria-live="polite"
                className="flex min-w-8 items-center justify-center px-1 text-sm font-bold text-foreground tabular-price sm:min-w-9"
              >
                {quantity}
              </div>
              <button
                type="button"
                disabled={isSoldOut || quantity >= 20}
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                aria-label={isAr ? "زيادة الكمية" : "Increase quantity"}
                className="flex size-9 items-center justify-center rounded-full bg-card text-foreground transition-colors duration-150 hover:bg-card/80 active:scale-[0.96] disabled:opacity-40"
              >
                <AppIcon icon={Add01Icon} size={15} />
              </button>
            </div>

            <Button
              type="button"
              size="lg"
              disabled={isSoldOut}
              onClick={handleAdd}
              className={cn(
                "h-11 min-w-0 flex-1 justify-between gap-2 rounded-full px-3.5 text-xs font-bold transition-opacity duration-150 sm:px-5 sm:text-sm",
                !isReadyToAdd && !isSoldOut && "opacity-75 hover:bg-primary",
              )}
            >
              <span className="truncate">
                {isSoldOut
                  ? isAr ? "غير متاح حالياً" : "Sold Out"
                  : !isReadyToAdd
                    ? isAr ? "اختار الأول" : "Select option"
                    : isAr ? "أضف" : "Add"}
              </span>
              <bdi dir="ltr" className="shrink-0 tabular-price">
                {(totalPiasters / 100).toLocaleString("en-EG")}{" "}
                {isAr ? "ج.م" : "EGP"}
              </bdi>
            </Button>
          </div>
        </DrawerFooter>
      </div>
    </div>
  );
}

export function DishCustomizerDrawer({
  dish,
  open,
  onOpenChange,
}: DishCustomizerDrawerProps) {
  return (
    <Drawer
      open={open && dish !== null}
      onOpenChange={onOpenChange}
      showSwipeHandle={false}
      swipeDirection="down"
    >
      <DrawerContent className="rounded-[28px] md:rounded-[32px] md:data-[swipe-axis=y]:max-w-[760px]">
        {dish ? (
          <DishCustomizerBody
            key={dish.id}
            dish={dish}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
