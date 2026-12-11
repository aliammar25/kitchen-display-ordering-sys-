/** About / Our Story page (`/about`). */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowRight02Icon,
  ArrowUpRight01Icon,
  Call02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Location01Icon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { buttonVariants } from "@/components/ui/button";
import { PLATFORM_BRAND, RESTAURANT_BRAND } from "@/config/brand";

interface CraftPillar {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly bodyEn: string;
  readonly bodyAr: string;
}

const PILLARS: ReadonlyArray<CraftPillar> = [
  {
    titleEn: "Cooked to Order",
    titleAr: "أكل يتعمل بالطلب",
    bodyEn:
      "Local halal beef smashed on cast iron, charcoal-grilled platters, and 48-hour sourdough pizza baked the moment you fire.",
    bodyAr:
      "سماش برجر بلدي على الجريل، مشويات على الفحم، وبيتزا بعجينة متخمرة 48 ساعة، كل طبق يتجهز وقت ما تطلبه.",
  },
  {
    titleEn: "Order at Your Pace",
    titleAr: "اطلب من ترابيزتك براحتك",
    bodyEn:
      "Browse the menu, pick your toppings and notes, and send straight to the kitchen without waiting for a server.",
    bodyAr:
      "تصفح المنيو، عدّل إضافاتك وملاحظاتك، وابعت للمطبخ مباشرة من غير ما تستنى حد.",
  },
  {
    titleEn: "One Shared Check",
    titleAr: "فاتورة واحدة وتقسيم سهل",
    bodyEn:
      "Everyone at the table adds to one live bag while keeping control of their own dishes, then pays their exact share in seconds.",
    bodyAr:
      "كل واحد يضيف أطباقه في سلة الترابيزة ويتحكم في طلباته، ويدفع نصيبه بالضبط في ثواني.",
  },
];

function AboutPage() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div className="bg-background text-foreground">
      <section className="mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
        <div className="flex flex-col items-start gap-4">
          <div className="flex items-center gap-4">
            <KraveMark variant="ember" className="size-12 shrink-0 sm:size-14" />
            <h1 className="text-3xl font-bold tracking-[-0.03em] sm:text-5xl rtl:leading-[1.32]">
              {isAr ? "أكل مظبوط، ومن غير انتظار." : "Good food, no waiting around."}
            </h1>
          </div>

          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {isAr
              ? "كريف مطعم برجر وبيتزا ومشويات بمطبخ مفتوح، بتطلب فيه من ترابيزتك مباشرة وتقسم الحساب بسهولة."
              : "Krave is a neighborhood burger, pizza, and grill kitchen, cooked to order on an open pass and ordered right from your table."}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
          <div className="overflow-hidden rounded-[24px] bg-card shadow-card md:col-span-7">
            <DishImage
              src="/images/krave-dining-room.jpg"
              alt={
                isAr
                  ? "صالة مطعم كريف المفتوحة على المطبخ"
                  : "Krave sunlit open-kitchen dining room"
              }
              className="aspect-[16/11] h-full w-full md:aspect-auto"
            />
          </div>
          <div className="grid grid-cols-2 gap-5 md:col-span-5 md:grid-cols-1">
            <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
              <DishImage
                src="/images/krave-open-fire-pass.jpg"
                alt={
                  isAr
                    ? "تجهيز البيتزا والأطباق في مطبخ كريف المفتوح"
                    : "Chef finishing pizza at Krave's open kitchen pass"
                }
                className="aspect-[16/10] w-full"
              />
            </div>
            <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
              <DishImage
                src="/images/krave-table-feast-combo.jpg"
                alt={
                  isAr
                    ? "ترابيزة كريف عليها سماش برجر وبيتزا وبطاطس ومشروبات"
                    : "Krave sharing feast on a sunlit limestone table"
                }
                className="aspect-[16/10] w-full"
              />
            </div>
          </div>
        </div>

        <div className="mt-10 rounded-[24px] bg-card p-6 shadow-card sm:p-9">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
            <div className="md:col-span-4">
              <h2 className="text-2xl font-bold tracking-tight text-foreground rtl:leading-[1.35]">
                {isAr ? "ليه عملنا كريف؟" : "Why we built Krave"}
              </h2>
            </div>

            <div className="flex flex-col gap-3.5 text-sm leading-relaxed text-muted-foreground sm:text-base md:col-span-8">
              <p>
                {isAr
                  ? "عملنا كريف على فكرتين بساط: أكل يتعمل بالطلب وقت ما تطلبه، وقعدة مريحة تحترم وقتك. من غير ما تنده على المنيو، ولا تستنى الحساب بالثلث ساعة، ولا تقعد تحسب نصيب كل واحد مع صحابك."
                  : "We started Krave around two simple ideas: food cooked the moment you order it, and a dining room that respects your time. No flagging down menus, no twenty-minute wait for the check, and no mental math when splitting with friends."}
              </p>
              <p>
                {isAr
                  ? "كل واحد على الترابيزة يضيف أطباقه في سلة واحدة، يبعت للمطبخ مباشرة، ويدفع نصيبه في ثواني، وتفضل القعدة ليك ولصحابك."
                  : "Every seat joins the same live table bag, fires straight to the kitchen, and settles their exact share in seconds, so the evening stays about the people at your table."}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {PILLARS.map((pillar) => (
            <div
              key={pillar.titleEn}
              className="flex flex-col gap-2 rounded-[24px] bg-surface-tint p-6"
            >
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {isAr ? pillar.titleAr : pillar.titleEn}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {isAr ? pillar.bodyAr : pillar.bodyEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-2 pb-16 sm:px-6 sm:pb-20">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="flex flex-col justify-between gap-6 rounded-[24px] bg-card p-6 shadow-card sm:p-8">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  {isAr ? "زورنا في الصالة" : "Visit the Dining Room"}
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {isAr
                    ? "مفتوحين يوميا للغدا والعشا ولمة الصحاب، تقدر تحجز مسبقا أو تشرفنا مباشرة."
                    : "Open daily for lunch, dinner, and group tables, book ahead or walk right in."}
                </p>
              </div>

              <div className="flex flex-col gap-3 text-sm text-foreground">
                <a
                  href={RESTAURANT_BRAND.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center justify-between gap-2.5 transition-colors hover:text-primary"
                >
                  <span className="flex items-center gap-2.5">
                    <AppIcon
                      icon={Location01Icon}
                      size={16}
                      className="shrink-0 text-primary"
                    />
                    <span className="font-normal">
                      {isAr
                        ? RESTAURANT_BRAND.locationAr
                        : RESTAURANT_BRAND.locationEn}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary-ink group-hover:underline">
                    <span>{isAr ? "على الخريطة" : "Open in Maps"}</span>
                    <AppIcon icon={ArrowUpRight01Icon} size={13} mirrorInRtl />
                  </span>
                </a>
                <div className="flex items-center gap-2.5">
                  <AppIcon
                    icon={Clock01Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  <span className="font-normal">
                    {isAr
                      ? RESTAURANT_BRAND.hoursAr
                      : RESTAURANT_BRAND.hoursEn}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <AppIcon
                    icon={Call02Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  <a
                    href={RESTAURANT_BRAND.phoneHref}
                    className="text-xs font-bold text-primary-ink hover:underline sm:text-sm"
                  >
                    <bdi dir="ltr">{RESTAURANT_BRAND.phoneDisplay}</bdi>
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/table"
                className={buttonVariants({ variant: "default" })}
              >
                <span>{isAr ? "افتح ترابيزتك" : "Find Your Table"}</span>
                <AppIcon
                  icon={ArrowRight02Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
              <Link
                to="/menu"
                className={buttonVariants({ variant: "outline" })}
              >
                {isAr ? "تصفح المنيو" : "See the Menu"}
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-2xl bg-surface-tint p-6 sm:p-8">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <KraveMark className="size-9 rounded-xl" />
                  <h2 className="text-lg font-bold tracking-tight text-foreground">
                    {isAr
                      ? PLATFORM_BRAND.poweredByAr
                      : PLATFORM_BRAND.poweredByEn}
                  </h2>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {isAr
                    ? "نظام الصالة والمطبخ اللي بيدير سلة الترابيزة المشتركة، وتقسيم الحساب، وتوجيه الطلبات على شاشة المطبخ."
                    : "The tableside and kitchen system running our shared table bags, instant bill splitting, and live kitchen pass."}
                </p>
              </div>

              <div className="flex flex-col gap-3 text-sm text-foreground">
                <div className="flex items-center gap-2.5">
                  <AppIcon
                    icon={CheckmarkCircle02Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  <span className="font-normal">
                    {isAr
                      ? "سلة ترابيزة مشتركة متزامنة لحظيا لكل الضيوف"
                      : "Live shared table bag synced across every seat"}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <AppIcon
                    icon={CheckmarkCircle02Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  <span className="font-normal">
                    {isAr
                      ? "تقسيم حساب عادل والدفع أونلاين أو عند الكاشير"
                      : "Fair bill splitting with online or cashier checkout"}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <AppIcon
                    icon={CheckmarkCircle02Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  <span className="font-normal">
                    {isAr
                      ? "توجيه مباشر لمحطات المطبخ ومتابعة حالة الطلب"
                      : "Instant kitchen station routing & live order tracker"}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/flamelink"
                className={buttonVariants({ variant: "outline" })}
              >
                <span>{isAr ? "إزاي FlameLink بيشتغل" : "How FlameLink Works"}</span>
                <AppIcon
                  icon={ArrowUpRight01Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export const Route = createFileRoute("/about")({
  component: AboutPage,
});
