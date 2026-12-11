/** Homepage interactive step rail explaining dine-in QR ordering and split checkout. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  FireIcon,
  QrCode01Icon,
  UserGroupIcon,
} from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FlowStepSpec {
  readonly ordinal: string;
  readonly icon: typeof QrCode01Icon;
  readonly titleEn: string;
  readonly titleAr: string;
  readonly detailEn: string;
  readonly detailAr: string;
}

const FLOW_STEPS: ReadonlyArray<FlowStepSpec> = [
  {
    ordinal: "01",
    icon: QrCode01Icon,
    titleEn: "Open or join table",
    titleAr: "افتح أو انضم لترابيزة",
    detailEn: "Scan the table QR or share your 4-digit PIN, no app or sign-up.",
    detailAr: "امسح كود الترابيزة أو شارك كود الـ 4 أرقام، بدون تطبيق أو حساب.",
  },
  {
    ordinal: "02",
    icon: UserGroupIcon,
    titleEn: "Customize together",
    titleAr: "خصصوا أطباقكم سوا",
    detailEn: "Everyone adds their own smash, pizza, dips, and allergy notes live.",
    detailAr: "كل فرد بيختار أطباقه وإضافاته وملاحظات الحساسية في نفس السلة.",
  },
  {
    ordinal: "03",
    icon: FireIcon,
    titleEn: "Pay & fire to kitchen",
    titleAr: "ادفع وابعت للمطبخ",
    detailEn: "Pay online or at the cashier; tickets route straight to 4 live stations.",
    detailAr: "ادفع أونلاين أو عند الكاشير، والطلب بيوصل فوراً للشيف عشان يبدأ تحضيره.",
  },
  {
    ordinal: "04",
    icon: CheckmarkCircle02Icon,
    titleEn: "Served hot & split",
    titleAr: "ينزل سخن ومتقسّم",
    detailEn: "Track every plate live, then pay your own dishes or split evenly.",
    detailAr: "تابع تجهيز كل طبق لحظة بلحظة، وقسّم الحساب بالتساوي أو حسب أطباقك.",
  },
];

export function FlameLinkFlowRail() {
  const { locale } = useAppAppearance();
  const { session, cartItemCount } = useKraveStore();
  const isAr = locale === "ar";
  const [activeStep, setActiveStep] = useState(0);

  const progressPct = (activeStep / (FLOW_STEPS.length - 1)) * 100;

  return (
    <section
      aria-labelledby="flamelink-flow-title"
      className="bg-surface-tint/75 py-14 sm:py-20"
    >
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:mb-9 md:flex-row md:items-end">
          <div className="flex flex-col gap-2">
            <h2
              id="flamelink-flow-title"
              className="text-2xl font-bold tracking-[-0.03em] text-balance text-foreground sm:text-3xl lg:text-[2.15rem]"
            >
              {isAr
                ? "اطلب واستمتع بأكلك في 4 خطوات سهلة."
                : "From table scan to hot plates, in 4 steps."}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/table"
              className={cn(
                buttonVariants({ variant: "default", size: "sm" }),
                "h-10 rounded-full px-4 text-xs font-bold",
              )}
            >
              <AppIcon icon={QrCode01Icon} size={14} data-icon="inline-start" />
              <span>
                {session.isJoined
                  ? isAr
                    ? `ترابيزة ${session.tableNumber}`
                    : `Back to Table ${session.tableNumber}`
                  : isAr
                    ? "افتح ترابيزة الآن"
                    : "Claim a Table"}
              </span>
            </Link>
            <Link
              to="/flamelink"
              className="group inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-foreground transition-colors hover:text-primary-ink"
            >
              <span>{isAr ? "كيف يعمل النظام" : "See FlameLink"}</span>
              <AppIcon icon={ArrowRight02Icon} size={14} mirrorInRtl />
            </Link>
          </div>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[12.5%] top-[21px] hidden h-[3px] overflow-hidden rounded-full bg-border md:block"
          >
            <div
              style={{
                transform: `scaleX(${progressPct / 100})`,
              }}
              className="h-full w-full origin-left bg-primary/45 rtl:origin-right"
            />
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute start-[21px] top-[22px] bottom-[calc(25%-14px)] w-[2.5px] overflow-hidden rounded-full bg-border md:hidden"
          >
            <div
              style={{
                transform: `scaleY(${progressPct / 100})`,
              }}
              className="h-full w-full origin-top bg-primary/45"
            />
          </div>

          <ol className="relative z-10 grid grid-cols-1 gap-3.5 md:grid-cols-4 md:gap-4">
            {FLOW_STEPS.map((step, idx) => {
              let liveTag: string | null = null;
              if (idx === 0 && session.isJoined) {
                liveTag = isAr
                  ? `متصل · ترابيزة ${session.tableNumber}`
                  : `Live · Table ${session.tableNumber}`;
              } else if (idx === 1 && cartItemCount > 0) {
                liveTag = isAr
                  ? `${cartItemCount} أصناف في السلة`
                  : `${cartItemCount} in shared bag`;
              }
              const isLiveActive = liveTag !== null;

              const isCurrent = idx === activeStep;

              return (
                <li
                  key={step.ordinal}
                  className="relative flex items-start gap-3.5 md:flex-col md:gap-4"
                >
                  <button
                    type="button"
                    aria-pressed={isCurrent}
                    aria-label={isAr ? step.titleAr : step.titleEn}
                    onClick={() => setActiveStep(idx)}
                    onMouseEnter={() => setActiveStep(idx)}
                    className={cn(
                      "relative z-10 flex size-11 shrink-0 items-center justify-center rounded-2xl transition-colors md:mx-auto",
                      isCurrent
                        ? "bg-primary text-primary-foreground shadow-md"
                        : "bg-raised text-foreground/80 shadow-xs hover:text-primary",
                    )}
                  >
                    <AppIcon icon={step.icon} size={18} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    onMouseEnter={() => setActiveStep(idx)}
                    className={cn(
                      "flex min-w-0 flex-1 flex-col justify-start gap-1.5 rounded-2xl p-4 text-start transition-colors md:h-full md:w-full",
                      isCurrent
                        ? "bg-raised shadow-card dark:ring-1 dark:ring-primary/40"
                        : "bg-transparent hover:bg-raised/45",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "text-xs font-bold tabular-price transition-colors",
                          isCurrent ? "text-primary" : "text-primary-ink",
                        )}
                      >
                        {step.ordinal}
                      </span>
                      {isLiveActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-status-ready-bg px-2 py-0.5 text-xs font-bold text-status-ready">
                          <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full bg-status-ready"
                          />
                          <span>{liveTag}</span>
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-[15px]">
                      {isAr ? step.titleAr : step.titleEn}
                    </h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {isAr ? step.detailAr : step.detailEn}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
