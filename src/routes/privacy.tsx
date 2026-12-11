/** Bilingual /privacy policy page. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import { KraveMark } from "@/components/brand/KraveMark";
import { buttonVariants } from "@/components/ui/button";
import { RESTAURANT_BRAND } from "@/config/brand";

interface PolicySection {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly bodyEn: string;
  readonly bodyAr: string;
}

const PRIVACY_SECTIONS: ReadonlyArray<PolicySection> = [
  {
    titleEn: "1. Information We Collect",
    titleAr: "1. البيانات اللي بنجمعها",
    bodyEn:
      "When you sign in, place an order, or book a table at Krave (Road 9, Maadi, Cairo), we collect the details needed to serve you: your email address, display name, optional profile fields (phone number, birthday, gender, avatar, and dietary notes), active table session seat details, orders, and reservation records.",
    bodyAr:
      "لما تسجل دخول أو تطلب أوردر أو تحجز ترابيزة في كريف (شارع 9، المعادي، القاهرة)، بنجمع البيانات اللازمة لتقديم الخدمة بس: بريدك الإلكتروني، اسم العرض، بيانات الحساب الاختيارية (رقم الموبايل، تاريخ الميلاد، النوع، الصورة الشخصية، وملاحظات الحساسية)، بيانات جلستك على الترابيزة، طلباتك، وحجوزاتك.",
  },
  {
    titleEn: "2. Accounts, Sessions & Local Storage",
    titleAr: "2. الحسابات والجلسات والتخزين المحلي",
    bodyEn:
      "Krave uses secure sign-in backed by Convex sessions. We also store lightweight preferences in your browser (language, light/dark theme, active table seat token, and recent order tracking tokens) so your shared table bag stays synced without re-entering your PIN on every refresh.",
    bodyAr:
      "كريف بيستخدم تسجيل دخول آمن مع جلسات محفوظة على خوادم Convex. كمان بنحفظ تفضيلات بسيطة على متصفحك (اللغة، وضع الإضاءة، رمز جلستك على الترابيزة، ورموز متابعة آخر طلباتك) عشان سلة الترابيزة تفضل متزامنة من غير ما تدخل الكود في كل تحديث.",
  },
  {
    titleEn: "3. Card Payments via Stripe",
    titleAr: "3. الدفع بالبطاقة عبر Stripe",
    bodyEn:
      "Online card payments and digital receipts are processed directly by Stripe. Krave never receives, reads, or stores your full card number, expiry date, or CVV. We only store the payment reference, settlement status, and receipt link needed to route your paid order to our kitchen and handle refunds or invoices.",
    bodyAr:
      "عمليات الدفع أونلاين والإيصالات الرقمية بتتم مباشرة عن طريق Stripe. كريف لا يستقبل ولا يحفظ رقم بطاقتك أو رمز الأمان (CVV) أبدا. بنحتفظ فقط برقم مرجع الدفع وحالة السداد ورابط الإيصال لإرسال طلبك للمطبخ وإصدار الفواتير أو الاسترداد عند الحاجة.",
  },
  {
    titleEn: "4. Reservations & Dining Communications",
    titleAr: "4. الحجوزات ورسائل الخدمة",
    bodyEn:
      "Your reservation name, phone number, email, party size, and special requests are used solely to assign tables, send booking confirmations or updates, and contact you if your table is ready. We do not sell or rent guest contact information to third parties.",
    bodyAr:
      "الاسم ورقم الموبايل والإيميل وعدد الضيوف والملاحظات الخاصة في الحجز بنستخدمهم فقط لتخصيص الترابيزة وإرسال تأكيد أو تحديث الحجز والتواصل معاك وقت وصولك. إحنا لا نبيع ولا نشارك بيانات ضيوفنا مع أي جهات تسويقية خارجية.",
  },
  {
    titleEn: "5. Managing & Deleting Your Account",
    titleAr: "5. تعديل وحذف حسابك",
    bodyEn:
      "You can update your profile or delete your account anytime from your Account page. When you delete your account, we immediately revoke all active sign-in sessions, cancel upcoming confirmed reservations, remove you from active table sessions, and scrub your personal identifiers (name, email, phone, birthday, photo, dietary note, and favorites). Anonymized order and audit records are retained strictly for restaurant accounting and tax compliance.",
    bodyAr:
      "تقدر تعدّل بياناتك أو تحذف حسابك في أي وقت من صفحة حسابي. بمجرد حذف الحساب، بنلغي كل جلسات الدخول فورا، ونلغي الحجوزات القادمة المؤكدة، ونخرجك من أي جلسة ترابيزة نشطة، ونمسح بياناتك الشخصية (الاسم، الإيميل، رقم الموبايل، تاريخ الميلاد، الصورة، ملاحظات الحساسية، والمفضلة). بنحتفظ بس بسجلات الطلبات المحاسبية بشكل مجهول الهوية لأغراض الحسابات والضرائب.",
  },
];

function PrivacyPage() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div className="bg-background text-foreground">
      <article className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
        <header className="flex flex-col gap-2.5 pb-8">
          <div className="flex items-center gap-3">
            <KraveMark variant="ember" className="size-9 shrink-0" />
            <h1 className="text-3xl font-bold tracking-[-0.03em] sm:text-4xl rtl:leading-[1.3]">
              {isAr ? "سياسة الخصوصية" : "Privacy Policy"}
            </h1>
          </div>
          <p className="text-xs text-muted-foreground">
            {isAr
              ? "كريف · شارع 9، المعادي · آخر تحديث نوفمبر 2026"
              : "Krave · Road 9, Maadi · Updated Nov 2026"}
          </p>
        </header>

        <div className="flex flex-col gap-8">
          {PRIVACY_SECTIONS.map((section) => (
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
              {isAr ? "6. تواصل معنا بخصوص خصوصيتك" : "6. Privacy Questions"}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              {isAr
                ? "لو عندك أي استفسار بخصوص بياناتك، تواصل معنا على "
                : "For any privacy or data requests, reach us at "}
              <a
                href={`mailto:${RESTAURANT_BRAND.email}`}
                className="font-normal text-primary-ink hover:underline"
              >
                <bdi dir="ltr">{RESTAURANT_BRAND.email}</bdi>
              </a>
              {isAr ? " أو على " : " or call "}
              <a
                href={RESTAURANT_BRAND.phoneHref}
                className="text-xs font-bold text-primary-ink hover:underline sm:text-sm"
              >
                <bdi dir="ltr">{RESTAURANT_BRAND.phoneDisplay}</bdi>
              </a>
              {isAr
                ? ` (${RESTAURANT_BRAND.locationAr}).`
                : ` (${RESTAURANT_BRAND.locationEn}).`}
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                to="/account"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                {isAr ? "إدارة حسابي" : "Manage My Account"}
              </Link>
              <Link
                to="/terms"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {isAr ? "الشروط والأحكام" : "Terms of Service"}
              </Link>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});
