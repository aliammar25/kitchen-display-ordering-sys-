/** FlameLink Platform Showcase page (`/flamelink`). */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowRight02Icon,
  ArrowUpRight01Icon,
  CreditCardIcon,
  FireIcon,
  LockIcon,
  QrCode01Icon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { DishImage } from "@/components/shared/DishImage";
import { buttonVariants } from "@/components/ui/button";
import { PLATFORM_BRAND } from "@/config/brand";
import { formatEgp, splitEquallyPiasters } from "@/domain/money";
import {
  FlameLinkShowcase,
  type FlameLinkSampleItem,
} from "@/features/flamelink/FlameLinkShowcase";
import { cn } from "@/lib/utils";

type SplitPreviewMode = "full" | "mine" | "split";

interface SystemStep {
  readonly ordinal: string;
  readonly titleEn: string;
  readonly titleAr: string;
  readonly bodyEn: string;
  readonly bodyAr: string;
  readonly icon: typeof QrCode01Icon;
}

const SYSTEM_STEPS: ReadonlyArray<SystemStep> = [
  {
    ordinal: "01",
    titleEn: "PIN-protected table sessions",
    titleAr: "جلسات ترابيزة بكود 4 أرقام",
    bodyEn:
      "First guest opens an available table and shares the 4-digit PIN. Friends sync into the same check with brute-force lockout protection.",
    bodyAr:
      "أول ضيف يفتح الترابيزة ويشارك كود 4 أرقام مع صحابه للانضمام لنفس الفاتورة بأمان كامل وحماية ضد التخمين.",
    icon: QrCode01Icon,
  },
  {
    ordinal: "02",
    titleEn: "Per-diner bag ownership",
    titleAr: "ملكية واضحة لكل ضيف",
    bodyEn:
      "Each diner controls only their own plates, nobody can accidentally remove a friend's order, while '+1 For Me' clones any dish under your name.",
    bodyAr:
      "كل ضيف يتحكم في أطباقه فقط بدون تعديل طلبات صحابه بالغلط، وزر (+1 ليا) يضيف نفس الطبق باسمك فورا.",
    icon: LockIcon,
  },
  {
    ordinal: "03",
    titleEn: "Exact split ledger",
    titleAr: "تقسيم فاتورة مضبوط بالجنيه",
    bodyEn:
      "Pay the full check, only your own dishes, or split evenly across seated diners, with one-tap friend coverage if someone's card fails.",
    bodyAr:
      "ادفع الفاتورة كاملة، أو أطباقك فقط، أو بالتساوي على الجالسين، مع إمكانية تغطية نصيب أي صديق بضغطة لو الكارت وقف.",
    icon: CreditCardIcon,
  },
  {
    ordinal: "04",
    titleEn: "Pay-first 4-station KDS",
    titleAr: "شاشة مطبخ ذكية لكل الأقسام",
    bodyEn:
      "Orders route to Grill, Oven, Charcoal, and Bar only once 100% paid, with live sold-out sync back to every guest's phone.",
    bodyAr:
      "الطلبات تدخل الجريل والفرن والفحم والبار فور اكتمال الدفع فقط، مع مزامنة لحظية للأصناف الخلصانة على موبايلات الضيوف.",
    icon: FireIcon,
  },
];

function FlameLinkPage() {
  const { locale } = useAppAppearance();
  const { menuDishes } = useKraveStore();
  const isAr = locale === "ar";
  const [splitMode, setSplitMode] = useState<SplitPreviewMode>("split");

  const smashDish = menuDishes.find((d) => d.id === "double-smash-burger");
  const pizzaDish = menuDishes.find((d) => d.id === "hot-honey-pepperoni-pizza");
  const friesDish = menuDishes.find((d) => d.id === "truffle-parmesan-fries");

  const sampleBag: ReadonlyArray<FlameLinkSampleItem> = [
    {
      id: "fl-1",
      ownerEn: "Salma",
      ownerAr: "سلمى",
      avatarId: 5,
      isYou: true,
      nameEn: smashDish?.nameEn ?? "Double Smash",
      nameAr: smashDish?.nameAr ?? "دبل سماش",
      piasters: smashDish?.pricePiasters ?? 27_500,
    },
    {
      id: "fl-2",
      ownerEn: "Karim",
      ownerAr: "كريم",
      avatarId: 2,
      isYou: false,
      nameEn: pizzaDish?.nameEn ?? "Hot Honey Double Pepperoni",
      nameAr: pizzaDish?.nameAr ?? "دبل بيبروني بالعسل الحراق",
      piasters: pizzaDish?.pricePiasters ?? 37_500,
    },
    {
      id: "fl-3",
      ownerEn: "Nour",
      ownerAr: "نور",
      avatarId: 1,
      isYou: false,
      nameEn: friesDish?.nameEn ?? "Truffle Parmesan Fries",
      nameAr: friesDish?.nameAr ?? "بطاطس ترافل وبارميزان",
      piasters: friesDish?.pricePiasters ?? 17_500,
    },
  ];

  const totalPiasters = sampleBag.reduce((sum, item) => sum + item.piasters, 0);
  const equalShares = splitEquallyPiasters(totalPiasters, sampleBag.length);
  const myOnlyPiasters = sampleBag
    .filter((item) => item.isYou)
    .reduce((sum, item) => sum + item.piasters, 0);

  const activeDue =
    splitMode === "full"
      ? totalPiasters
      : splitMode === "mine"
        ? myOnlyPiasters
        : (equalShares[0] ?? 0);

  return (
    <div className="bg-background text-foreground">
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(58%_55%_at_50%_0%,color-mix(in_oklch,var(--primary)_9%,transparent),transparent_72%)]"
        />

        <div className="relative mx-auto max-w-5xl px-4 pt-10 pb-10 sm:px-6 sm:pt-14 sm:pb-12">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <div className="mb-5 inline-flex items-center gap-2">
              <KraveMark className="h-7 w-auto" />
              <span className="text-base font-bold tracking-[-0.025em] text-foreground">
                {PLATFORM_BRAND.name}
              </span>
            </div>

            <h1 className="text-4xl font-bold leading-[1.12] tracking-[-0.04em] text-balance text-foreground sm:text-6xl rtl:leading-[1.32] rtl:tracking-normal">
              {isAr ? (
                <>
                  من الترابيزة للمطبخ مباشرة.{" "}
                  <span className="text-primary">بدون انتظار.</span>
                </>
              ) : (
                <>
                  From every table to the pass.{" "}
                  <span className="text-primary">Live in real time.</span>
                </>
              )}
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
              {isAr
                ? "خريطة ترابيزات لحظية، سلة مشتركة بصلاحيات لكل ضيف، تقسيم فاتورة واضح وسريع، وشاشة مطبخ موزعة على كل الأقسام، كلها شغالة الآن في كريف."
                : "Live floor plans, per-diner shared bags, instant bill splitting, and a 4-station kitchen pass, all running live right now inside Krave."}
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/staff"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-12 rounded-full px-7 text-sm font-bold",
                )}
              >
                <span>
                  {isAr
                    ? "افتح بوابة فريق العمل (المطبخ / الكاشير / الإدارة)"
                    : "Open Staff Portal (KDS · POS · Admin)"}
                </span>
                <AppIcon
                  icon={ArrowUpRight01Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
              <Link
                to="/table"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "lg" }),
                  "h-12 rounded-full px-6 text-sm font-bold",
                )}
              >
                <span>{isAr ? "جرّب خريطة الترابيزات" : "Try Floor Plan"}</span>
                <AppIcon
                  icon={ArrowRight02Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
            </div>
          </div>

          <FlameLinkShowcase
            locale={locale}
            sampleBag={sampleBag}
            totalPiasters={totalPiasters}
          />
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-8">
          <h2 className="text-2xl font-bold tracking-[-0.03em] sm:text-4xl">
            {isAr
              ? "أربع مراحل مترابطة من أول ما تقعد."
              : "Four connected stages from seat to kitchen."}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SYSTEM_STEPS.map((step) => (
            <div
              key={step.ordinal}
              className="flex flex-col gap-3 rounded-2xl bg-surface-tint p-6"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-raised text-primary shadow-2xs">
                  <AppIcon icon={step.icon} size={18} />
                </span>
                <span className="text-xs font-bold text-muted-foreground tabular-price">
                  {step.ordinal}
                </span>
              </div>

              <h3 className="text-base font-bold tracking-tight text-foreground">
                {isAr ? step.titleAr : step.titleEn}
              </h3>

              <p className="text-sm leading-relaxed text-muted-foreground">
                {isAr ? step.bodyAr : step.bodyEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="rounded-[24px] bg-card p-6 shadow-card sm:p-10">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-balance sm:text-3xl">
                {isAr
                  ? "تقسيم فاتورة واضح، بدون أي فرق."
                  : "Exact piaster bill splitting."}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {isAr
                  ? "جرّب تبديل طريقة الدفع على 3 أطباق فعلية من منيو كريف. التقسيم بالتساوي يتقفل تلقائياً على عدد الجالسين فقط."
                  : "Toggle payment modes across 3 live dishes from Krave's menu. Equal splits lock to actual seated diners so shares always total 100%."}
              </p>
            </div>

            <div className="flex flex-col gap-4 rounded-[24px] bg-surface-tint p-5 lg:col-span-7">
              <div
                role="group"
                aria-label={isAr ? "طريقة التقسيم" : "Split mode"}
                className="grid grid-cols-3 gap-1 rounded-full bg-raised p-1 text-xs shadow-2xs"
              >
                {(
                  [
                    { id: "full", en: "Full Check", ar: "الفاتورة كاملة" },
                    { id: "mine", en: "My Items", ar: "أطباقي فقط" },
                    { id: "split", en: "Equal ÷3", ar: "بالتساوي ÷3" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={splitMode === mode.id}
                    onClick={() => setSplitMode(mode.id)}
                    className={cn(
                      "rounded-full py-2 font-bold transition-colors duration-150",
                      splitMode === mode.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {isAr ? mode.ar : mode.en}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                {sampleBag.map((item) => {
                  const highlighted =
                    splitMode === "full" || splitMode === "split" || item.isYou;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-2xl bg-raised px-4 py-3 text-xs transition-opacity duration-150",
                        highlighted ? "opacity-100 shadow-2xs" : "opacity-45",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AvatarDot
                          avatarId={item.avatarId}
                          name={item.ownerEn}
                          size="xs"
                          ringless
                        />
                        <div className="min-w-0">
                          <span className="block truncate font-bold text-foreground">
                            {isAr ? item.nameAr : item.nameEn}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {isAr ? item.ownerAr : item.ownerEn}
                          </span>
                        </div>
                      </div>
                      <bdi
                        dir="ltr"
                        className="shrink-0 font-bold text-foreground tabular-price"
                      >
                        {formatEgp(item.piasters, locale)}
                      </bdi>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-baseline justify-between gap-3 border-t border-border/60 pt-3.5">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-foreground">
                    {splitMode === "full"
                      ? isAr
                        ? "إجمالي الترابيزة"
                        : "Full Table Check"
                      : splitMode === "mine"
                        ? isAr
                          ? "نصيب سلمى (أطباقها فقط)"
                          : "Salma's Items Only"
                        : isAr
                          ? "نصيب الفرد (÷ 3 جالسين)"
                          : "Each Seated Diner (÷ 3)"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {isAr
                      ? "الأسعار شاملة 14% ضريبة القيمة المضافة"
                      : "Prices include 14% VAT"}
                  </span>
                </div>
                <bdi
                  dir="ltr"
                  className="text-2xl font-bold text-primary-ink tabular-price"
                >
                  {formatEgp(activeDue, locale)}
                </bdi>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6 sm:pb-20">
        <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-6 p-7 sm:p-10 lg:col-span-7">
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <KraveMark variant="ember" className="size-7 shrink-0" />
                  <span
                    aria-hidden="true"
                    className="text-xs font-bold text-muted-foreground/60"
                  >
                    ×
                  </span>
                  <KraveMark className="h-7 w-auto shrink-0"
                  />
                </div>
                <h2 className="text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">
                  {isAr
                    ? "كريف هي صالتنا الحية، وفليم لينك هو المحرك."
                    : "Krave is our dining room. FlameLink is the engine."}
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                  {isAr
                    ? "كل ترابيزة، وسلة مشتركة، وعملية دفع، وتذكرة مطبخ على هذا الموقع تعمل على نفس النظام الحي الآن."
                    : "Every table, shared bag, Stripe checkout, and kitchen station ticket on this site runs on this exact engine right now."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/table"
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-11 rounded-full px-6 font-bold",
                  )}
                >
                  <span>{isAr ? "افتح ترابيزة الآن" : "Open a Table"}</span>
                  <AppIcon
                    icon={ArrowRight02Icon}
                    data-icon="inline-end"
                    mirrorInRtl
                  />
                </Link>
                <Link
                  to="/staff"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "lg" }),
                    "h-11 rounded-full px-6 font-bold",
                  )}
                >
                  <span>{isAr ? "بوابة الطاقم" : "Staff Portal"}</span>
                  <AppIcon
                    icon={ArrowUpRight01Icon}
                    data-icon="inline-end"
                    mirrorInRtl
                  />
                </Link>
              </div>
            </div>

            <div className="min-h-[240px] bg-surface-tint lg:col-span-5">
              <DishImage
                src="/images/krave-flamelink-evening.jpg"
                alt={
                  isAr
                    ? "أجواء صالة مطعم كريف المسائية المفتوحة على المطبخ"
                    : "Krave evening open-kitchen dining room running FlameLink"
                }
                outlined={false}
                className="aspect-[16/10] h-full w-full lg:aspect-auto"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export const Route = createFileRoute("/flamelink")({
  component: FlameLinkPage,
});
