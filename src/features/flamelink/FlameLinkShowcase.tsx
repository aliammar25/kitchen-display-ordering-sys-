/** Interactive FlameLink operations overview showcasing KDS, cashier, and admin workflows. */
import { useState } from "react";
import {
  AppIcon,
  CheckmarkCircle02Icon,
  LockIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";
import { handleTabListKeyDown } from "@/lib/aria-tabs";

const PREVIEW_STAGES = [
  { id: "table", labelEn: "01 Table Bag", labelAr: "01 الترابيزة" },
  { id: "gate", labelEn: "02 Pay Gate", labelAr: "02 الدفع" },
  { id: "kds", labelEn: "03 Kitchen Pass", labelAr: "03 المطبخ" },
] as const;

type PreviewStageId = (typeof PREVIEW_STAGES)[number]["id"];

export interface FlameLinkSampleItem {
  readonly id: string;
  readonly ownerEn: string;
  readonly ownerAr: string;
  readonly avatarId: number;
  readonly isYou: boolean;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly piasters: number;
}

interface FlameLinkShowcaseProps {
  readonly locale: "en" | "ar";
  readonly sampleBag: ReadonlyArray<FlameLinkSampleItem>;
  readonly totalPiasters: number;
}

export function FlameLinkShowcase({
  locale,
  sampleBag,
  totalPiasters,
}: FlameLinkShowcaseProps) {
  const isAr = locale === "ar";
  const [previewStage, setPreviewStage] = useState<PreviewStageId>("table");

  return (
    <div
      data-surface="dark-pass"
      className="mt-12 overflow-hidden rounded-[24px] bg-pass p-5 text-pass-foreground shadow-dock sm:p-8"
    >
      <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-bold tracking-tight text-pass-foreground sm:text-xl">
          {isAr
            ? "شاهد كيف يتحرك الطلب عبر 3 مراحل متزامنة"
            : "See how every table order flows in real time"}
        </h2>

        <div
          role="tablist"
          aria-label={isAr ? "مراحل نظام FlameLink" : "FlameLink stages"}
          onKeyDown={(event) =>
            handleTabListKeyDown(
              event,
              PREVIEW_STAGES.findIndex((stage) => stage.id === previewStage),
              PREVIEW_STAGES.length,
              isAr,
              (index) => setPreviewStage(PREVIEW_STAGES[index]!.id),
            )
          }
          className="relative min-w-0 max-w-full rounded-full bg-pass-surface p-1 text-xs"
        >
          <div className="no-scrollbar overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,black_calc(100%-1.75rem),transparent)] rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.75rem),transparent)]">
            <div className="flex w-max items-center gap-1">
          {PREVIEW_STAGES.map((tab) => {
            const active = previewStage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`flamelink-tab-${tab.id}`}
                aria-controls="flamelink-stage-panel"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onClick={() => setPreviewStage(tab.id)}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-1.5 font-bold whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-pass-foreground/60",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-pass-muted hover:text-pass-foreground",
                )}
              >
                {isAr ? tab.labelAr : tab.labelEn}
              </button>
            );
          })}
            </div>
          </div>
        </div>
      </div>

      <div
        id="flamelink-stage-panel"
        role="tabpanel"
        aria-labelledby={`flamelink-tab-${previewStage}`}
        tabIndex={0}
        className="min-h-[240px] rounded-[24px] bg-pass-surface p-5 sm:p-6"
      >
        {previewStage === "table" ? (
          <div key="stage-table" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-status-ready" />
                <span className="text-sm font-bold text-pass-foreground">
                  {isAr
                    ? "ترابيزة 4 · 3 ضيوف متصلين الآن"
                    : "Table 4 · 3 seated diners synced"}
                </span>
              </div>
              <span className="text-xs font-bold text-primary tabular-price">
                PIN 4812
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {sampleBag.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl bg-pass p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AvatarDot
                        avatarId={item.avatarId}
                        name={item.ownerEn}
                        size="xs"
                        ringless
                      />
                      <span className="text-xs font-bold text-pass-foreground">
                        {isAr ? item.ownerAr : item.ownerEn}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-pass-muted">
                      {item.isYou ? (
                        isAr ? "طبقك" : "Editable"
                      ) : (
                        <>
                          <AppIcon icon={LockIcon} size={11} />
                          <span>{isAr ? "+1 ليا" : "+1 For Me"}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-pass-foreground">
                      {isAr ? item.nameAr : item.nameEn}
                    </p>
                    <bdi
                      dir="ltr"
                      className="mt-1 block text-xs font-bold text-pass-muted tabular-price"
                    >
                      {formatEgp(item.piasters, locale)}
                    </bdi>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : previewStage === "gate" ? (
          <div key="stage-gate" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-pass-foreground">
                {isAr
                  ? "بوابة الدفع قبل دخول المطبخ"
                  : "Pay-First Kitchen Gate"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-status-ready">
                <AppIcon icon={CheckmarkCircle02Icon} size={13} />
                <span>
                  {isAr
                    ? "شامل 14% ضريبة"
                    : "14% VAT included"}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-primary/14 p-4">
                <span className="text-xs font-bold text-primary">
                  {isAr ? "دفع أونلاين (Stripe)" : "Stripe Online"}
                </span>
                <bdi
                  dir="ltr"
                  className="mt-1.5 block text-2xl font-bold text-pass-foreground tabular-price"
                >
                  {formatEgp(totalPiasters, locale)}
                </bdi>
                <p className="mt-1 text-xs text-pass-muted">
                  {isAr
                    ? "يتأكد الدفع عبر Stripe ويدخل المطبخ فورا مع إيصال رقمي وفاتورة PDF."
                    : "Verified directly with Stripe, fires immediately to KDS with digital & PDF invoice."}
                </p>
              </div>
              <div className="rounded-2xl bg-pass p-4">
                <span className="text-xs font-bold text-pass-muted">
                  {isAr ? "أو الدفع عند الكاشير" : "Or Cashier Counter"}
                </span>
                <bdi
                  dir="ltr"
                  className="mt-1.5 block text-2xl font-bold text-pass-foreground tabular-price"
                >
                  #KR-402
                </bdi>
                <p className="mt-1 text-xs text-pass-muted">
                  {isAr
                    ? "يحجز الطلب بكود كاشير، ويبدأ التحضير تلقائيا بمجرد تأكيد الدفع."
                    : "Holds the order with a counter code and fires the moment cashier confirms."}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div key="stage-kds" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <bdi
                  dir="ltr"
                  className="text-sm font-bold text-pass-foreground tabular-price"
                >
                  #KR-402
                </bdi>
                <span aria-hidden="true" className="text-pass-muted/50">
                  ·
                </span>
                <span className="font-bold text-primary">
                  {isAr ? "ترابيزة 4" : "Table 4"}
                </span>
              </div>
              <span className="text-xs font-normal text-pass-muted">
                {isAr
                  ? "توزيع تلقائي على أقسام المطبخ"
                  : "Auto-routed across 4 stations"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  stationEn: "Cast Iron",
                  stationAr: "الجريل",
                  dishEn: `1× ${sampleBag[0]!.nameEn}`,
                  dishAr: `1× ${sampleBag[0]!.nameAr}`,
                  done: true,
                },
                {
                  stationEn: "Oven",
                  stationAr: "الفرن",
                  dishEn: `1× ${sampleBag[1]!.nameEn}`,
                  dishAr: `1× ${sampleBag[1]!.nameAr}`,
                  done: false,
                },
                {
                  stationEn: "Sides Pass",
                  stationAr: "البطاطس",
                  dishEn: `1× ${sampleBag[2]!.nameEn}`,
                  dishAr: `1× ${sampleBag[2]!.nameAr}`,
                  done: true,
                },
                {
                  stationEn: "Bar",
                  stationAr: "البار",
                  dishEn: "2× Karkadeh Mint",
                  dishAr: "2× كركديه نعناع",
                  done: true,
                },
              ].map((row) => (
                <div
                  key={row.stationEn}
                  className={cn(
                    "flex flex-col gap-1.5 rounded-2xl p-3.5",
                    row.done ? "bg-status-ready-bg/45" : "bg-primary/14",
                  )}
                >
                  <span className="text-xs font-normal text-pass-muted">
                    {isAr ? row.stationAr : row.stationEn}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-bold",
                      row.done
                        ? "text-status-ready line-through"
                        : "text-pass-foreground",
                    )}
                  >
                    {isAr ? row.dishAr : row.dishEn}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
