/** Menu Manager card: the free dish a table earns once its order reaches a set spend. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { MENU_CATEGORIES, type MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import {
  DEFAULT_TABLE_PERK_SETTINGS,
  MAX_TABLE_PERK_MAX_PER_TABLE,
  MAX_TABLE_PERK_THRESHOLD_PIASTERS,
  MIN_TABLE_PERK_THRESHOLD_PIASTERS,
} from "@/domain/table-perk";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import { cn } from "@/lib/utils";

interface PerkDraft {
  readonly enabled: boolean;
  readonly dishId: string;
  readonly thresholdEgp: string;
  readonly maxPerTable: string;
}

export function TablePerkCard({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const { tablePerk, soldOutIds } = useKraveStore();
  const saved = tablePerk ?? {
    ...DEFAULT_TABLE_PERK_SETTINGS,
    dishNameEn: null,
    dishNameAr: null,
    available: false,
  };

  const savedDraft: PerkDraft = {
    enabled: saved.enabled,
    dishId: saved.dishId,
    thresholdEgp: String(saved.thresholdPiasters / 100),
    maxPerTable: String(saved.maxPerTable ?? 1),
  };
  const [draft, setDraft] = useState<PerkDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const current = draft ?? savedDraft;

  const dishesByCategory = useMemo(() => {
    const active = data.allDishes.filter((dish) => !dish.isArchived);
    return MENU_CATEGORIES.map((category) => ({
      category,
      dishes: active.filter((dish) => dish.category === category.id),
    })).filter((group) => group.dishes.length > 0);
  }, [data.allDishes]);

  const selectedDish: MenuDish | undefined = data.allDishes.find(
    (dish) => dish.id === current.dishId,
  );
  const selectedSoldOut = Boolean(
    selectedDish &&
    (selectedDish.soldOut || soldOutIds.includes(selectedDish.id)),
  );
  const isDirty =
    draft !== null &&
    (draft.enabled !== savedDraft.enabled ||
      draft.dishId !== savedDraft.dishId ||
      Number(draft.thresholdEgp) !== Number(savedDraft.thresholdEgp) ||
      Number(draft.maxPerTable) !== Number(savedDraft.maxPerTable));

  const update = (patch: Partial<PerkDraft>) =>
    setDraft({ ...current, ...patch });

  const save = async () => {
    setBusy(true);
    try {
      const result = await data.updateTablePerk({
        enabled: current.enabled,
        dishId: current.dishId,
        thresholdPiasters: Math.round(Number(current.thresholdEgp) * 100),
        maxPerTable: Math.round(Number(current.maxPerTable)),
      });
      if (!result.ok) {
        toast.add({
          type: "error",
          title: isAr ? result.errorAr : result.errorEn,
        });
        return;
      }
      setDraft(null);
      toast.add({
        type: "success",
        title: isAr ? "تم حفظ هدية الترابيزة" : "Table perk saved",
      });
    } finally {
      setBusy(false);
    }
  };

  const dishName = selectedDish
    ? isAr
      ? selectedDish.nameAr
      : selectedDish.nameEn
    : isAr
      ? "طبق"
      : "a dish";
  const maxCount = Math.max(1, Math.round(Number(current.maxPerTable) || 1));
  const thresholdLabel = formatEgp(
    Math.round(Number(current.thresholdEgp || 0) * 100),
    locale,
  );

  return (
    <section
      aria-labelledby="table-perk-title"
      className="flex flex-col gap-4 rounded-[24px] bg-card p-5 shadow-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2
            id="table-perk-title"
            className="text-base font-bold tracking-tight text-foreground"
          >
            {isAr ? "هدية الترابيزة" : "Free table perk"}
          </h2>
          <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? "الترابيزة بتاخد طبق مجاني كل ما مجموع طلباتها يعدي المبلغ ده، لحد الحد الأقصى. المجموع بيتحسب على كل طلبات الزيارة، فتقسيم الطلب مش بيزود الهدايا. بيتبعت للمطبخ ويظهر في الفاتورة ببلاش."
              : "A table earns a free dish each time its running total passes this spend, up to the limit. Spend counts across the whole visit, so splitting orders never earns more. It goes to the kitchen and shows on the receipt as free."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "text-xs font-bold",
              current.enabled ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {current.enabled
              ? isAr
                ? "شغالة"
                : "On"
              : isAr
                ? "متوقفة"
                : "Off"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={current.enabled}
            aria-label={isAr ? "تشغيل هدية الترابيزة" : "Turn table perk on"}
            onClick={() => update({ enabled: !current.enabled })}
            className={cn(
              "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              current.enabled ? "bg-primary" : "bg-border",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-block size-5 rounded-full bg-white shadow-xs transition-transform duration-150",
                current.enabled
                  ? "translate-x-6 rtl:-translate-x-6"
                  : "translate-x-1 rtl:-translate-x-1",
              )}
            />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-3 sm:grid-cols-12",
          !current.enabled && "opacity-60",
        )}
      >
        <label className="flex flex-col gap-1.5 sm:col-span-5">
          <span className="text-xs font-bold text-foreground">
            {isAr ? "الطبق المجاني" : "Free dish"}
          </span>
          <select
            value={current.dishId}
            disabled={!current.enabled}
            onChange={(e) => update({ dishId: e.target.value })}
            className="h-10 rounded-2xl border border-input bg-background px-3 text-sm font-bold text-foreground"
          >
            {selectedDish ? null : (
              <option value={current.dishId}>
                {isAr ? "اختار طبق" : "Choose a dish"}
              </option>
            )}
            {dishesByCategory.map(({ category, dishes }) => (
              <optgroup
                key={category.id}
                label={isAr ? category.shortAr : category.shortEn}
              >
                {dishes.map((dish) => (
                  <option key={dish.id} value={dish.id}>
                    {isAr ? dish.nameAr : dish.nameEn} ·{" "}
                    {formatEgp(dish.pricePiasters, locale)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 sm:col-span-3">
          <span className="text-xs font-bold text-foreground">
            {isAr ? "طبق مجاني كل" : "One free dish every"}
          </span>
          <div className="relative">
            <Input
              type="number"
              inputMode="numeric"
              min={MIN_TABLE_PERK_THRESHOLD_PIASTERS / 100}
              max={MAX_TABLE_PERK_THRESHOLD_PIASTERS / 100}
              step="5"
              value={current.thresholdEgp}
              disabled={!current.enabled}
              onChange={(e) => update({ thresholdEgp: e.target.value })}
              className="h-10 rounded-2xl pe-12 text-sm font-bold tabular-price"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-xs font-bold text-muted-foreground"
            >
              {isAr ? "ج.م" : "EGP"}
            </span>
          </div>
        </label>

        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-xs font-bold text-foreground">
            {isAr ? "بحد أقصى للترابيزة" : "Up to, per table"}
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_TABLE_PERK_MAX_PER_TABLE}
            step="1"
            value={current.maxPerTable}
            disabled={!current.enabled}
            onChange={(e) => update({ maxPerTable: e.target.value })}
            className="h-10 rounded-2xl text-sm font-bold tabular-price"
          />
        </label>

        <div className="flex items-end sm:col-span-2">
          <Button
            type="button"
            variant={isDirty ? "default" : "secondary"}
            disabled={!isDirty || busy}
            onClick={() => void save()}
            className="h-10 w-full rounded-full text-xs font-bold"
          >
            {busy
              ? isAr
                ? "جاري الحفظ..."
                : "Saving..."
              : isDirty
                ? isAr
                  ? "حفظ التغييرات"
                  : "Save changes"
                : isAr
                  ? "محفوظ"
                  : "Saved"}
          </Button>
        </div>
      </div>

      <p
        className={cn(
          "rounded-2xl px-3.5 py-2.5 text-xs font-bold leading-relaxed",
          !current.enabled
            ? "bg-surface-tint text-muted-foreground"
            : selectedSoldOut
              ? "bg-destructive/10 text-destructive"
              : "bg-status-ready/10 text-status-ready",
        )}
      >
        {!current.enabled
          ? isAr
            ? "الهدية متوقفة. الضيوف مش هيشوفوا أي عرض."
            : "The perk is off. Guests don't see any offer."
          : selectedSoldOut
            ? isAr
              ? `${dishName} خلص حاليا، فالضيوف مش هيشوفوا الهدية لحد ما يرجع.`
              : `${dishName} is sold out, so guests won't see the perk until it's back.`
            : isAr
              ? maxCount > 1
                ? `كل ترابيزة تاخد ${dishName} مجانا كل ${thresholdLabel}، لحد ${maxCount} للزيارة.`
                : `كل ترابيزة تاخد ${dishName} واحد مجانا لما طلباتها توصل ${thresholdLabel}.`
              : maxCount > 1
                ? `Each table gets a free ${dishName} for every ${thresholdLabel} it orders, up to ${maxCount} per visit.`
                : `Each table gets one free ${dishName} once its orders reach ${thresholdLabel}.`}
      </p>
    </section>
  );
}
