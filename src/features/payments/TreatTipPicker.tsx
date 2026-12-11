/** Optional waiter tip selector computing exact piaster tip amounts. */
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeDigitsOnly } from "@/domain/input-validation";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

export interface TreatTipOption {
  readonly id: "coffee" | "croissant" | "dessert";
  readonly unitPiasters: number;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly popular?: boolean;
}

export const TREAT_TIP_OPTIONS: ReadonlyArray<TreatTipOption> = [
  {
    id: "coffee",
    unitPiasters: 1500,
    labelEn: "Coffee",
    labelAr: "قهوة",
  },
  {
    id: "croissant",
    unitPiasters: 3000,
    labelEn: "Croissant",
    labelAr: "كرواسون",
    popular: true,
  },
  {
    id: "dessert",
    unitPiasters: 5000,
    labelEn: "Dessert",
    labelAr: "تحلية",
  },
];

const MAX_TREAT_QTY = 10;

function TreatIllustration({
  kind,
  active,
}: {
  readonly kind: TreatTipOption["id"];
  readonly active: boolean;
}) {
  if (kind === "coffee") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        fill="none"
        className={cn(
          "size-6 shrink-0 transition-colors duration-150",
          active ? "text-primary" : "text-foreground/75",
        )}
      >
        <path
          d="M11 6.5C11 5.2 12.2 4.5 12.2 3.2M16 6.5C16 5.2 17.2 4.5 17.2 3.2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity={active ? 1 : 0.55}
        />
        <path
          d="M7.5 11.5H20.5V19.5C20.5 23.1 17.6 26 14 26C10.4 26 7.5 23.1 7.5 19.5V11.5Z"
          fill="currentColor"
          fillOpacity={active ? 0.18 : 0.08}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M20.5 13.5H23C24.7 13.5 26 14.8 26 16.5C26 18.2 24.7 19.5 23 19.5H20.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M6.5 27.5H21.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (kind === "croissant") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        fill="none"
        className={cn(
          "size-6 shrink-0 transition-colors duration-150",
          active ? "text-primary" : "text-foreground/75",
        )}
      >
        <path
          d="M5.5 20.5C5.5 14 10.2 9 16 9C21.8 9 26.5 14 26.5 20.5C26.5 22.3 25 23.5 23.2 23.5C21.8 23.5 20.8 22.5 20.2 21.5C19 22.3 17.6 22.8 16 22.8C14.4 22.8 13 22.3 11.8 21.5C11.2 22.5 10.2 23.5 8.8 23.5C7 23.5 5.5 22.3 5.5 20.5Z"
          fill="currentColor"
          fillOpacity={active ? 0.2 : 0.08}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12.2 10.2L10.8 21.2M19.8 10.2L21.2 21.2M16 9.2V22.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity={active ? 0.9 : 0.55}
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="none"
      className={cn(
        "size-6 shrink-0 transition-colors duration-150",
        active ? "text-primary" : "text-foreground/75",
      )}
    >
      <path
        d="M6.5 16.5L18.5 8.5C21.5 10.5 24.2 13.4 25.5 16.5H6.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 16.5H25.5V24.5C25.5 25.3 24.8 26 24 26H8C7.2 26 6.5 25.3 6.5 24.5V16.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.12 : 0.04}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 21H25.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="2.5 2"
      />
      <circle cx="16" cy="7" r="2" fill="currentColor" />
    </svg>
  );
}

interface TreatTipPickerProps {
  readonly tipPiasters: number;
  readonly baseAmountPiasters?: number;
  readonly onChangeTipPiasters: (piasters: number) => void;
  readonly locale: "en" | "ar";
  readonly captionEn?: string;
  readonly captionAr?: string;
}

export function TreatTipPicker({
  tipPiasters,
  baseAmountPiasters,
  onChangeTipPiasters,
  locale,
  captionEn,
  captionAr,
}: TreatTipPickerProps) {
  const isAr = locale === "ar";
  const hasPositiveBase =
    baseAmountPiasters === undefined || baseAmountPiasters > 0;

  const [selectedTreatId, setSelectedTreatId] = useState<
    TreatTipOption["id"] | null
  >(
    () =>
      TREAT_TIP_OPTIONS.find((opt) => opt.unitPiasters === tipPiasters)?.id ??
      null,
  );
  const [treatQty, setTreatQty] = useState<number>(1);
  const [customOpen, setCustomOpen] = useState<boolean>(
    () =>
      tipPiasters > 0 &&
      !TREAT_TIP_OPTIONS.some((opt) => opt.unitPiasters === tipPiasters),
  );
  const [customDraft, setCustomDraft] = useState<string>(() =>
    tipPiasters > 0 &&
    !TREAT_TIP_OPTIONS.some((opt) => opt.unitPiasters === tipPiasters)
      ? String(Math.round(tipPiasters / 100))
      : "",
  );

  if (!hasPositiveBase) {
    return null;
  }

  const activeTreat =
    selectedTreatId !== null && tipPiasters > 0 && !customOpen
      ? (TREAT_TIP_OPTIONS.find(
          (opt) =>
            opt.id === selectedTreatId &&
            opt.unitPiasters * treatQty === tipPiasters,
        ) ?? null)
      : null;

  const inferredTreat =
    activeTreat ??
    (!customOpen && tipPiasters > 0
      ? (TREAT_TIP_OPTIONS.find((opt) => opt.unitPiasters === tipPiasters) ??
        null)
      : null);

  const resolvedQty =
    inferredTreat && tipPiasters > 0
      ? Math.max(1, Math.round(tipPiasters / inferredTreat.unitPiasters))
      : 1;

  const isCustomActive =
    customOpen || (tipPiasters > 0 && inferredTreat === null);
  const customInputValue = customOpen
    ? customDraft
    : tipPiasters > 0
      ? String(Math.round(tipPiasters / 100))
      : "";

  const clearTip = () => {
    setSelectedTreatId(null);
    setTreatQty(1);
    setCustomOpen(false);
    setCustomDraft("");
    onChangeTipPiasters(0);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-bold text-foreground">
            {isAr
              ? (captionAr ?? "بقشيش لفريق المطبخ (اختياري)")
              : (captionEn ?? "Tip the team (optional)")}
          </span>
          <span className="text-xs text-muted-foreground">
            {isAr
              ? "100% يذهب مباشرة لفريق المطبخ والصالة"
              : "100% goes straight to the kitchen & floor team"}
          </span>
        </div>

        {tipPiasters > 0 ? (
          <button
            type="button"
            onClick={clearTip}
            className="shrink-0 rounded-full bg-secondary/75 px-3 py-1 text-xs font-bold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {isAr ? "بدون بقشيش" : "Clear"}
          </button>
        ) : null}
      </div>

      <div
        role="group"
        aria-label={isAr ? "اختيار الإكرامية" : "Select tip treat"}
        className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4"
      >
        {TREAT_TIP_OPTIONS.map((opt) => {
          const active = inferredTreat?.id === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setCustomOpen(false);
                setCustomDraft("");
                if (active) {
                  clearTip();
                } else {
                  setSelectedTreatId(opt.id);
                  setTreatQty(1);
                  onChangeTipPiasters(opt.unitPiasters);
                }
              }}
              className={cn(
                "group relative flex flex-col items-center justify-between gap-1.5 rounded-2xl px-2 py-2.5 text-center transition-[background-color,box-shadow,scale] duration-150 active:scale-[0.97] motion-reduce:active:scale-100",
                active
                  ? "bg-primary/[0.11] text-foreground ring-2 ring-primary"
                  : "bg-surface-tint/80 text-foreground/90 hover:bg-secondary/85",
              )}
            >
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-full transition-colors duration-150",
                  active
                    ? "bg-primary/15 text-primary"
                    : "bg-raised/90 text-foreground/80",
                )}
              >
                <TreatIllustration kind={opt.id} active={active} />
              </span>

              <div className="flex flex-col items-center gap-0.5">
                <span className="text-xs font-bold leading-tight text-foreground">
                  {isAr ? opt.labelAr : opt.labelEn}
                </span>
                <bdi
                  dir="ltr"
                  className={cn(
                    "text-xs font-bold tabular-price",
                    active ? "text-primary-ink" : "text-muted-foreground",
                  )}
                >
                  {formatEgp(opt.unitPiasters, locale)}
                </bdi>
              </div>
            </button>
          );
        })}

        {/* Custom EGP Amount Card */}
        <button
          type="button"
          aria-pressed={isCustomActive}
          onClick={() => {
            if (isCustomActive) {
              clearTip();
            } else {
              setSelectedTreatId(null);
              setTreatQty(1);
              setCustomOpen(true);
            }
          }}
          className={cn(
            "group flex flex-col items-center justify-between gap-1.5 rounded-2xl px-2 py-2.5 text-center transition-[background-color,box-shadow,scale] duration-150 active:scale-[0.97] motion-reduce:active:scale-100",
            isCustomActive
              ? "bg-primary/[0.11] text-foreground ring-2 ring-primary"
              : "bg-surface-tint/80 text-foreground/90 hover:bg-secondary/85",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-base font-bold transition-colors duration-150",
              isCustomActive
                ? "bg-primary/15 text-primary-ink"
                : "bg-raised/90 text-muted-foreground",
            )}
          >
            +
          </span>
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-xs font-bold leading-tight text-foreground">
              {isAr ? "مخصص" : "Custom"}
            </span>
            <span className="text-xs font-bold text-muted-foreground tabular-price">
              {isCustomActive && tipPiasters > 0 ? (
                <bdi dir="ltr" className="text-primary-ink">
                  {formatEgp(tipPiasters, locale)}
                </bdi>
              ) : isAr ? (
                "أي مبلغ"
              ) : (
                "Any EGP"
              )}
            </span>
          </div>
        </button>
      </div>

      {/* Quantity Stepper Row when a Treat is Selected (1x Coffee, 2x Croissant, etc.) */}
      {inferredTreat ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-primary/[0.07] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="font-bold text-foreground">
              {isAr
                ? `${resolvedQty}× ${inferredTreat.labelAr} للفريق`
                : `${resolvedQty}× ${inferredTreat.labelEn} for the team`}
            </span>
            <bdi
              dir="ltr"
              className="text-xs font-bold text-primary-ink tabular-price"
            >
              +{formatEgp(tipPiasters, locale)}
            </bdi>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={isAr ? "تقليل العدد" : "Decrease treat quantity"}
              onClick={() => {
                if (resolvedQty <= 1) {
                  clearTip();
                  return;
                }
                const nextQty = resolvedQty - 1;
                setSelectedTreatId(inferredTreat.id);
                setTreatQty(nextQty);
                onChangeTipPiasters(inferredTreat.unitPiasters * nextQty);
              }}
              className="flex size-7 items-center justify-center rounded-full bg-raised text-sm font-bold text-foreground transition-colors hover:bg-secondary active:scale-[0.95]"
            >
              −
            </button>
            <span className="min-w-5 text-center text-xs font-bold text-foreground tabular-price">
              {resolvedQty}
            </span>
            <button
              type="button"
              disabled={resolvedQty >= MAX_TREAT_QTY}
              aria-label={isAr ? "زيادة العدد" : "Increase treat quantity"}
              onClick={() => {
                const nextQty = Math.min(MAX_TREAT_QTY, resolvedQty + 1);
                setSelectedTreatId(inferredTreat.id);
                setTreatQty(nextQty);
                onChangeTipPiasters(inferredTreat.unitPiasters * nextQty);
              }}
              className="flex size-7 items-center justify-center rounded-full bg-raised text-sm font-bold text-foreground transition-colors hover:bg-secondary active:scale-[0.95] disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
      ) : null}

      {isCustomActive ? (
        <div className="flex items-center gap-2 rounded-2xl bg-surface-tint/80 px-3 py-2">
          <Input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            value={customInputValue}
            onChange={(event) => {
              setCustomOpen(true);
              const digits = normalizeDigitsOnly(event.target.value, 4);
              const parsed = Number.parseInt(digits, 10);
              if (Number.isFinite(parsed) && parsed >= 0) {
                const clampedEgp = Math.min(1000, parsed);
                setCustomDraft(String(clampedEgp));
                onChangeTipPiasters(clampedEgp * 100);
              } else {
                setCustomDraft(digits);
                onChangeTipPiasters(0);
              }
            }}
            placeholder={
              isAr
                ? "اكتب المبلغ بالجنيه (مثال: 25)"
                : "Enter tip in EGP (e.g. 25)"
            }
            className="h-9 flex-1 rounded-full border-transparent bg-raised/90 px-3.5 text-sm shadow-none tabular-price focus-visible:border-primary/40 dark:ring-1 dark:ring-white/10"
          />
          <span className="shrink-0 text-xs font-bold text-muted-foreground">
            {isAr ? "ج.م" : "EGP"}
          </span>
        </div>
      ) : null}
    </div>
  );
}
