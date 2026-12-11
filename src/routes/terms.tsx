/** Bilingual /terms of service page. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import { KraveMark } from "@/components/brand/KraveMark";
import { buttonVariants } from "@/components/ui/button";
import { RESTAURANT_BRAND } from "@/config/brand";
import { GRACE_PERIOD_MINUTES } from "@/domain/reservation-time";

interface TermsSection {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly bodyEn: string;
  readonly bodyAr: string;
}

const TERMS_SECTIONS: ReadonlyArray<TermsSection> = [
  {
    titleEn: "1. Dining Room & Digital Ordering",
    titleAr: "1. الصالة والطلب من الترابيزة",
    bodyEn:
      "Krave operates daily at Road 9, Maadi, Cairo from 12:00 PM to 1:00 AM Cairo time (with a 30-minute wind-down until 1:30 AM for seated guests finishing their check). Menu items, modifiers, and live dish availability update in real time from our kitchen.",
    bodyAr:
      "مطعم كريف بيستقبل ضيوفه يوميا في شارع 9، المعادي، القاهرة من 12:00 الظهر حتى 1:00 صباحا بتوقيت القاهرة (مع 30 دقيقة إضافية حتى 1:30 صباحا للضيوف الموجودين لإنهاء الحساب). أصناف المنيو والإضافات وحالة التوفر بتتحدث لحظيا من المطبخ.",
  },
  {
    titleEn: "2. Shared Table Sessions & PINs",
    titleAr: "2. جلسات الترابيزة المشتركة والكود",
    bodyEn:
      "Each active table is protected by a 4-digit PIN so only guests seated at your table can join the shared bag. Guests control their own cart items and may split the check or pay for the table. Inactive table sessions expire automatically after 4 hours or at overnight service close (1:30 AM Cairo).",
    bodyAr:
      "كل ترابيزة نشطة محمية بكود من 4 أرقام عشان ضيوف الترابيزة فقط هم اللي ينضموا للسلة المشتركة. كل ضيف بيتحكم في أطباقه ويقدر يدفع نصيبه أو حساب الترابيزة بالكامل. جلسات الترابيزة غير النشطة بتتقفل تلقائيا بعد 4 ساعات أو مع الإغلاق اليومي (1:30 صباحا بتوقيت القاهرة).",
  },
  {
    titleEn: "3. Pricing, VAT, Payments & Cancellations",
    titleAr: "3. الأسعار والضريبة والدفع والإلغاء",
    bodyEn:
      "All menu prices are listed in Egyptian Pounds (EGP) and include 14% Egyptian VAT. Optional tips go to our hospitality team. Orders enter the kitchen strictly after payment clears (online via Stripe or confirmed at the cashier counter). Unpaid cashier holds can be cancelled before payment; once an order is paid and sent to the kitchen, it cannot be cancelled online. Please speak with our floor team if you need help.",
    bodyAr:
      "كل أسعار المنيو بالجنيه المصري وشاملة 14% ضريبة القيمة المضافة، والإكرامية اختيارية بالكامل. الطلبات بتدخل المطبخ فقط بعد إتمام الدفع (أونلاين عبر Stripe أو بتأكيد الكاشير في الصالة). تقدر تلغي الطلبات المعلقة عند الكاشير قبل الدفع، أما الطلبات المدفوعة اللي دخلت المطبخ فلا يمكن إلغاؤها أونلاين، ويرجى التواصل مع فريق الصالة لأي مساعدة.",
  },
  {
    titleEn: "4. Table Reservations & Grace Window",
    titleAr: "4. حجوزات الترابيزات وفترة السماح",
    bodyEn:
      `Confirmed reservations hold your assigned table(s) for a ${GRACE_PERIOD_MINUTES}-minute grace period past your booked time. If your plans change, please modify or cancel your booking ahead of time through your confirmation link or your Account page so other guests can be seated.`,
    bodyAr:
      `الحجز المؤكد بيحتفظ بترابيزتك لمدة ${GRACE_PERIOD_MINUTES} دقيقة سماح بعد موعد الحجز. لو مواعيدك اتغيرت، تقدر تعدّل أو تلغي حجزك بسهولة قبل الموعد من رابط إدارة الحجز أو من صفحة حسابي عشان نقدر نستقبل ضيوف تانيين.`,
  },
  {
    titleEn: "5. Reviews & Fair Use",
    titleAr: "5. التقييمات والاستخدام السليم",
    bodyEn:
      "Dish reviews are limited to signed-in guests who have ordered and paid for that dish. Please keep reviews respectful and accurate. Attempting to abuse table PINs, sign-in codes, payment flows, or staff workspaces may result in account suspension.",
    bodyAr:
      "تقييم الأطباق متاح فقط للضيوف المسجلين اللي طلبوا ودفعوا ثمن الطبق بالفعل. نرجو أن تكون التقييمات محترمة وحقيقية. أي محاولة لإساءة استخدام أكواد الترابيزات أو أكواد الدخول أو عمليات الدفع أو لوحات الطاقم قد تؤدي لتعطيل الحساب.",
  },
];

function TermsPage() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div className="bg-background text-foreground">
      <article className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
        <header className="flex flex-col gap-2.5 pb-8">
          <div className="flex items-center gap-3">
            <KraveMark variant="ember" className="size-9 shrink-0" />
            <h1 className="text-3xl font-bold tracking-[-0.03em] sm:text-4xl rtl:leading-[1.3]">
              {isAr ? "الشروط والأحكام" : "Terms of Service"}
            </h1>
          </div>
          <p className="text-xs text-muted-foreground">
            {isAr
              ? "كريف · شارع 9، المعادي · آخر تحديث نوفمبر 2026"
              : "Krave · Road 9, Maadi · Updated Nov 2026"}
          </p>
        </header>

        <div className="flex flex-col gap-8">
          {TERMS_SECTIONS.map((section) => (
            <section key={section.titleEn}>
              <h2 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                {isAr ? section.titleAr : section.titleEn}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                {isAr ? section.bodyAr : section.bodyEn}
              </p>
            </section>
          ))}

          <section>
            <h2 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
              {isAr ? "6. تواصل معنا" : "6. Contact Us"}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              {isAr
                ? "لأي استفسار عن الطلبات أو الفواتير أو الحجوزات، كلمنا على "
                : "Questions about an order, refund, or reservation? Contact us at "}
              <a
                href={`mailto:${RESTAURANT_BRAND.email}`}
                className="font-normal text-primary-ink hover:underline"
              >
                <bdi dir="ltr">{RESTAURANT_BRAND.email}</bdi>
              </a>
              {isAr ? " أو على " : " or "}
              <a
                href={RESTAURANT_BRAND.phoneHref}
                className="text-xs font-bold text-primary-ink hover:underline sm:text-sm"
              >
                <bdi dir="ltr">{RESTAURANT_BRAND.phoneDisplay}</bdi>
              </a>
              .
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                to="/menu"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                {isAr ? "تصفح المنيو" : "Explore Menu"}
              </Link>
              <Link
                to="/privacy"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {isAr ? "سياسة الخصوصية" : "Privacy Policy"}
              </Link>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}

export const Route = createFileRoute("/terms")({
  component: TermsPage,
});
