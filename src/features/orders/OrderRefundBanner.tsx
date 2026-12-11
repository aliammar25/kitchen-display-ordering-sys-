/** Bilingual refund status banner and pill for cancelled orders. */
import { Link } from "@tanstack/react-router";
import {
  Alert02Icon,
  AppIcon,
  ArrowUpRight01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import type { KitchenOrder, OrderCancellationCode, OrderRefundStatus } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

export function resolveEffectiveRefundStatus(
  order: Pick<
    KitchenOrder,
    "refundStatus" | "paymentStatus" | "stripePaymentIntentId" | "splitShares"
  >,
): OrderRefundStatus {
  if (order.refundStatus) {
    return order.refundStatus;
  }
  const hasPaidStripeSplit = Boolean(
    order.splitShares?.some(
      (s) =>
        s.paid &&
        s.stripePaymentIntentId &&
        s.holdStatus !== "held" &&
        s.holdStatus !== "capturing" &&
        s.holdStatus !== "released",
    ),
  );
  if (order.paymentStatus === "paid") {
    return order.stripePaymentIntentId || hasPaidStripeSplit
      ? "pending"
      : "manual_cashier";
  }
  return hasPaidStripeSplit ? "pending" : "none";
}

function getCancellationCodeLabel(
  code: OrderCancellationCode | undefined,
  isAr: boolean,
): string | null {
  switch (code) {
    case "kitchen_timeout":
      return isAr
        ? "لم يبدأ المطبخ التحضير خلال 45 دقيقة"
        : "Kitchen did not start within 45 minutes";
    case "service_close":
      return isAr ? "انتهى وقت الخدمة اليومي" : "Cancelled at service close";
    case "unpaid_timeout":
      return isAr ? "الطلب مندفعش كله في 20 دقيقة فاتلغى" : "Not fully paid within 20 minutes, so it was cancelled";
    case "table_closed":
      return isAr ? "تم إغلاق جلسة الترابيزة" : "Table session closed";
    case "staff_void":
      return isAr ? "تم الإلغاء بواسطة فريق المطعم" : "Voided by restaurant staff";
    case "guest_cancelled":
      return isAr ? "تم الإلغاء بناءً على طلبك" : "Cancelled at your request";
    case "sold_out":
      return isAr ? "طبق خلص قبل الخصم، فمفيش حاجة اتخصمت" : "A dish sold out before charging, so nothing was charged";
    default:
      return null;
  }
}

interface RefundMeta {
  readonly status: OrderRefundStatus;
  readonly pillLabel: string;
  readonly title: string;
  readonly description: string;
  readonly surfaceClass: string;
  readonly pillClass: string;
  readonly dotClass: string;
}

function getRefundBannerMetaByStatus(
  order: KitchenOrder,
  isAr: boolean,
  locale: "en" | "ar",
): RefundMeta {
  const status = resolveEffectiveRefundStatus(order);
  const amountValue =
    order.refundedPiasters ??
    order.refundAmountPiasters ??
    (order.paymentStatus === "paid"
      ? order.totalPiasters
      : (order.splitShares ?? [])
          .filter(
            (s) =>
              s.paid &&
              s.stripePaymentIntentId &&
              s.holdStatus !== "held" &&
              s.holdStatus !== "capturing" &&
              s.holdStatus !== "released",
          )
          .reduce((sum, s) => sum + s.amountPiasters, 0));
  const amountText = amountValue > 0 ? formatEgp(amountValue, locale) : "";

  switch (status) {
    case "succeeded":
      return {
        status,
        pillLabel: isAr ? "تم الرد عبر Stripe" : "Refunded to card via Stripe",
        title: isAr
          ? `تم رد المبلغ للبطاقة عبر Stripe${amountText ? ` (${amountText})` : ""}`
          : `Refunded to card via Stripe${amountText ? ` (${amountText})` : ""}`,
        description: isAr
          ? "تمت معالجة الاسترداد عبر Stripe. يظهر المبلغ في كشف حساب البطاقة خلال 5–10 أيام عمل حسب البنك."
          : "Your Stripe refund succeeded. Depending on your bank, funds typically appear on your statement within 5–10 business days.",
        surfaceClass: "bg-status-ready-bg text-status-ready",
        pillClass: "bg-status-ready-bg text-status-ready",
        dotClass: "bg-status-ready",
      };
    case "pending":
      return {
        status,
        pillLabel: isAr ? "جاري رد المبلغ" : "Refund processing",
        title: isAr
          ? `جاري رد المبلغ عبر Stripe${amountText ? ` (${amountText})` : ""}`
          : `Refund processing${amountText ? ` (${amountText})` : ""}`,
        description: isAr
          ? "تم بدء الاسترداد التلقائي عبر Stripe إلى بطاقتك. سيتم تحديث الحالة فور التأكيد."
          : "An automatic Stripe refund has been initiated to your card. Status updates automatically once confirmed.",
        surfaceClass: "bg-primary/10 text-primary-ink dark:text-primary",
        pillClass: "bg-primary/10 text-primary-ink dark:text-primary",
        dotClass: "bg-primary",
      };
    case "manual_cashier":
      return {
        status,
        pillLabel: isAr ? "استرداد نقدي عند الكاشير" : "Cash refund at counter",
        title: isAr
          ? `استرداد نقدي عند الكاشير${amountText ? ` (${amountText})` : ""}`
          : `Cash refund at counter${amountText ? ` (${amountText})` : ""}`,
        description: isAr
          ? `تم دفع هذا الطلب عند الكاشير. اعرض الكود #${order.id} للكاشير في فرع المعادي لاستلام المبلغ نقداً.`
          : `This order was paid at the counter. Show #${order.id} to our Maadi cashier for an immediate cash refund.`,
        surfaceClass: "bg-primary/10 text-primary-ink dark:text-primary",
        pillClass: "bg-primary/10 text-primary-ink dark:text-primary",
        dotClass: "bg-primary",
      };
    case "failed":
      return {
        status,
        pillLabel: isAr ? "فشل الرد، تواصل مع الطاقم" : "Refund failed, contact staff",
        title: isAr
          ? "فشل الرد التلقائي، تواصل مع الطاقم"
          : "Refund failed, contact staff",
        description: isAr
          ? `تعذر إتمام الرد التلقائي عبر Stripe. برجاء التواصل مع الطاقم برقم الطلب #${order.id} لإتمام الاسترداد فوراً.`
          : `Automatic Stripe refund could not complete. Please contact our team with #${order.id} so we can complete your refund immediately.`,
        surfaceClass: "bg-destructive/10 text-destructive",
        pillClass: "bg-destructive/10 text-destructive",
        dotClass: "bg-destructive",
      };
    case "none":
    default:
      return {
        status: "none",
        pillLabel: isAr ? "بدون خصم" : "No charge",
        title: isAr ? "لم يتم خصم أي مبلغ" : "No charge",
        description: isAr
          ? "تم إلغاء الطلب قبل إتمام الدفع ولم يتم خصم أي مبلغ."
          : "This order was cancelled before payment was captured, so no charge was made.",
        surfaceClass: "bg-surface-tint text-muted-foreground",
        pillClass: "bg-surface-tint text-muted-foreground",
        dotClass: "bg-muted-foreground/60",
      };
  }
}

export function getRefundBannerMeta(
  order: KitchenOrder,
  isAr: boolean,
  locale: "en" | "ar",
): RefundMeta {
  const meta = getRefundBannerMetaByStatus(order, isAr, locale);
  if (
    order.cancellationCode !== "kitchen_timeout" ||
    (meta.status !== "succeeded" &&
      meta.status !== "pending" &&
      meta.status !== "manual_cashier")
  ) {
    return meta;
  }
  const cashPartToo = meta.status !== "manual_cashier" && Boolean(order.refundError?.startsWith("Hand back "));
  const cardLine =
    meta.status === "succeeded"
      ? isAr ? "ورجعنا المبلغ على كارتك" : "and refunded your card"
      : isAr ? "وبدأنا نرجّع المبلغ على كارتك (البنك ممكن ياخد كام يوم)" : "and started a refund to your card (banks can take a few days)";
  return {
    ...meta,
    description:
      meta.status === "manual_cashier"
        ? isAr
          ? "المطبخ ما بدأش طلبك في الوقت، فألغيناه. اعرض الشاشة دي على الكاشير عشان تستلم فلوسك."
          : "The kitchen didn't start your order in time, so we cancelled it. Show this screen at the cashier to get your money back."
        : isAr
          ? `المطبخ ما بدأش طلبك في الوقت، فألغيناه ${cardLine}.${cashPartToo ? " الجزء اللي اتدفع كاش هتستلمه من الكاشير." : ""} اعرض الشاشة دي لطاقم الصالة.`
          : `The kitchen didn't start your order in time, so we cancelled it ${cardLine}.${cashPartToo ? " The part paid in cash comes back at the cashier." : ""} Show this screen to our staff.`,
  };
}

export function OrderRefundPill({
  order,
  isAr,
  locale,
  className,
}: {
  readonly order: KitchenOrder;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
  readonly className?: string;
}) {
  const meta = getRefundBannerMeta(order, isAr, locale);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold",
        meta.pillClass,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.dotClass)} />
      <span>{meta.pillLabel}</span>
    </span>
  );
}

export function OrderRefundBanner({
  order,
  isAr,
  locale,
  showReason = true,
  className,
}: {
  readonly order: KitchenOrder;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
  readonly showReason?: boolean;
  readonly className?: string;
}) {
  const meta = getRefundBannerMeta(order, isAr, locale);
  const reasonLabel =
    getCancellationCodeLabel(order.cancellationCode, isAr) ??
    order.cancelledReason?.trim() ??
    null;

  const icon =
    meta.status === "succeeded"
      ? CheckmarkCircle02Icon
      : meta.status === "failed"
        ? Alert02Icon
        : Clock01Icon;

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 rounded-2xl p-4 text-xs",
        meta.surfaceClass,
        className,
      )}
    >
      <div className="flex items-center gap-2 font-bold">
        <AppIcon icon={icon} size={16} className="shrink-0" />
        <span>{meta.title}</span>
      </div>
      <p className="leading-relaxed opacity-90">{meta.description}</p>
      {order.cancellationCode === "kitchen_timeout" ? (
        <div className="flex flex-col gap-1 pt-1">
          <span className="text-xs font-bold">
            {isAr ? "كود التذكرة" : "Ticket code"}
          </span>
          <bdi
            dir="ltr"
            className="w-fit text-3xl font-bold tracking-tight tabular-price sm:text-4xl"
          >
            #{order.id}
          </bdi>
        </div>
      ) : null}
      {showReason &&
      reasonLabel &&
      order.cancellationCode !== "kitchen_timeout" ? (
        <p className="text-xs font-normal opacity-80">
          {isAr ? `السبب: ${reasonLabel}` : `Reason: ${reasonLabel}`}
        </p>
      ) : null}
    </div>
  );
}

export function CancelledReceiptActions({
  order,
  isAr,
  locale,
}: {
  readonly order: KitchenOrder;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
}) {
  return (
    <div className="flex flex-col gap-3">
      <OrderRefundBanner
        order={order}
        isAr={isAr}
        locale={locale}
        showReason={false}
      />
      {order.stripeReceiptUrl ? (
        <a
          href={order.stripeReceiptUrl}
          target="_blank"
          rel="noreferrer"
          className={cn(
            buttonVariants({ variant: "secondary", size: "sm" }),
            "h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary",
          )}
        >
          <span>{isAr ? "إيصال الدفع" : "Stripe Receipt"}</span>
          <AppIcon icon={ArrowUpRight01Icon} size={13} mirrorInRtl />
        </a>
      ) : null}
      <Link
        to="/table"
        className={cn(
          buttonVariants({ variant: "default", size: "sm" }),
          "h-10 w-full justify-center rounded-full font-bold",
        )}
      >
        {isAr ? "العودة للترابيزة" : "Back to Table"}
      </Link>
    </div>
  );
}
