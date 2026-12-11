/** Homepage Maadi Delivery Waitlist card (`#delivery`). */
import { useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  DeliveryTruck01Icon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { isValidEmailAddress } from "@/domain/input-validation";
import { useTurnstile } from "@/components/shared/use-turnstile";
import { cn } from "@/lib/utils";

export function MaadiDeliveryBannerSection() {
  const { locale } = useAppAppearance();
  const { waitlistEmail, joinWaitlist } = useKraveStore();
  const isAr = locale === "ar";
  const [email, setEmail] = useState(waitlistEmail ?? "");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const turnstile = useTurnstile(
    "waitlist",
    isAr
      ? "فشل التحقق. حدّث الصفحة وحاول تاني."
      : "Verification failed. Please retry.",
  );
  const [statusFeedback, setStatusFeedback] = useState<{
    readonly kind: "joined" | "already";
    readonly email: string;
  } | null>(null);
  const isSameAsSaved = Boolean(
    waitlistEmail &&
      email.trim().toLowerCase() === waitlistEmail.trim().toLowerCase(),
  );

  const handleWaitlist = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || submittingRef.current) {
      return;
    }
    const cleaned = email.trim().toLowerCase();
    if (!isValidEmailAddress(cleaned)) {
      setErrorMsg(
        isAr ? "اكتب بريد إلكتروني صحيح." : "Enter a valid email address.",
      );
      return;
    }
    setErrorMsg(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const turnstileToken = await turnstile.ensureToken();
      if (turnstile.isEnabled && !turnstileToken) {
        setErrorMsg(
          isAr
            ? "تعذر إكمال التحقق الأمني. تأكد من الاتصال وحاول تاني."
            : "Security verification could not complete. Check your connection and try again.",
        );
        return;
      }

      const res = await joinWaitlist(cleaned, turnstileToken ?? undefined);
      if (!res.ok) {
        setErrorMsg(
          isAr
            ? "حصلت مشكلة في التسجيل، جرب تاني."
            : "Could not join list, try again.",
        );
        return;
      }
      if (res.alreadyJoined) {
        setStatusFeedback({ kind: "already", email: cleaned });
        toast.add({
          type: "info",
          title: isAr ? "إيميلك مسجل بالفعل" : "Already on the waitlist",
          description: isAr
            ? "متطمن، مسجل عندنا وهنبعتلك فور إطلاق التوصيل."
            : "You're already saved, we won't send duplicate emails.",
        });
        return;
      }
      setStatusFeedback({ kind: "joined", email: cleaned });
      toast.add({
        type: "success",
        title: isAr
          ? "تم تسجيلك وبعتنالك تأكيد على الإيميل"
          : "You're on the waitlist, check your inbox",
        description: isAr
          ? `تم إرسال رسالة تأكيد إلى ${cleaned} مع توصيل مجاني على أول أوردر.`
          : `Confirmation sent to ${cleaned} with free delivery on your first order.`,
      });
    } catch {
      setErrorMsg(
        isAr
          ? "حصلت مشكلة في الاتصال، جرب تاني."
          : "Connection error. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      turnstile.reset();
    }
  };

  return (
    <section
      id="delivery"
      className="bg-surface-tint/75 py-14 sm:py-20"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div className="flex flex-col gap-3">
              <span className="inline-flex w-fit items-center gap-2 text-xs font-bold text-primary-ink">
                <AppIcon
                  icon={DeliveryTruck01Icon}
                  size={14}
                  className="text-primary"
                />
                <span>{isAr ? "قريباً" : "Launching soon"}</span>
              </span>

              <h2 className="text-2xl font-bold tracking-[-0.03em] text-balance text-foreground sm:text-4xl">
                {isAr
                  ? "كريف لحد باب بيتك، قريباً."
                  : "Krave delivery is coming home."}
              </h2>

              <p className="max-w-lg text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base">
                {isAr
                  ? "نفس السماش والبيتزا في عبوات كريف الحرارية عشان توصلك سخنة ومقرمشة. سجل إيميلك عشان يوصلك إشعار أول ما التوصيل يفتح مع توصيل مجاني على أول أوردر."
                  : "The same smash burgers and oven-baked pizza, packed in custom vented Krave boxes so everything arrives crisp. Join the launch list for early access and free first delivery."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <form
                onFocusCapture={turnstile.arm}
                onPointerDownCapture={turnstile.arm}
                onSubmit={(event) => {
                  void handleWaitlist(event);
                }}
                className="flex w-full max-w-lg flex-col gap-2.5 sm:flex-row sm:items-center"
              >
                <Input
                  id="waitlist-email"
                  type="email"
                  required
                  maxLength={120}
                  aria-label={isAr ? "البريد الإلكتروني" : "Email address"}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setErrorMsg(null);
                    setStatusFeedback(null);
                  }}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-full bg-raised px-4 sm:flex-1"
                />
                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting || isSameAsSaved || turnstile.isVerifying}
                  className="h-11 shrink-0 rounded-full px-6 font-bold active:scale-[0.98]"
                >
                  <span>
                    {turnstile.isVerifying
                      ? isAr
                        ? "جاري التحقق..."
                        : "Verifying..."
                      : submitting
                        ? isAr
                          ? "جاري التسجيل..."
                          : "Joining..."
                        : isSameAsSaved
                          ? isAr
                            ? "تم التسجيل"
                            : "On the List"
                          : isAr
                            ? "انضم لقائمة الانتظار"
                            : "Join Waitlist"}
                  </span>
                  <AppIcon
                    icon={ArrowRight02Icon}
                    data-icon="inline-end"
                    mirrorInRtl
                  />
                </Button>
              </form>
              {turnstile.widget}
              {errorMsg ? (
                <p role="alert" className="px-2 text-xs font-normal text-destructive">
                  {errorMsg}
                </p>
              ) : statusFeedback ? (
                <div
                  role="status"
                  className={cn(
                    "mt-1 inline-flex w-fit max-w-full items-start gap-2 rounded-2xl px-3.5 py-2 text-xs font-normal",
                    statusFeedback.kind === "joined"
                      ? "bg-status-ready-bg text-status-ready"
                      : "bg-secondary text-muted-foreground",
                  )}
                >
                  <AppIcon icon={CheckmarkCircle02Icon} size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {statusFeedback.kind === "joined"
                      ? isAr
                        ? `تم التسجيل وبعتنالك تأكيد على ${statusFeedback.email}.`
                        : `Confirmed, we emailed ${statusFeedback.email}.`
                      : isAr
                        ? `${statusFeedback.email} مسجل بالفعل في قائمة الانتظار.`
                        : `${statusFeedback.email} is already on the launch list.`}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

        <div className="overflow-hidden rounded-[28px] bg-card shadow-card lg:col-span-5">
          <DishImage
            src="/images/krave-delivery-packaging.jpg"
            alt={
              isAr
                ? "عبوات توصيل كريف: شنطة ورقية وعلبة برجر وعلبة بيتزا وكوب كركديه مثلج"
                : "Krave delivery packaging: kraft takeaway bag, burger box, pizza box and iced karkadeh cup"
            }
            outlined={false}
            className="aspect-[4/3] w-full rounded-[28px]"
          />
        </div>
      </div>
    </section>
  );
}
