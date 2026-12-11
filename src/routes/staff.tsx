/** Staff Portal Sign-In & Workspace Launcher (`/staff`). */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowRight02Icon,
  LockIcon,
  Logout01Icon,
} from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { MemberRole } from "@/domain/contracts";
import { PasswordlessAuthCard } from "@/features/auth/PasswordlessAuthCard";
import { SignOutConfirmDialog } from "@/features/auth/SignOutConfirmDialog";
import { getDefaultWorkspaceRoute } from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

interface StaffRouteSearch {
  readonly redirect?: string;
}

const ALLOWED_STAFF_REDIRECTS = new Set(["/admin", "/cashier", "/kds", "/floor"]);

function resolvePostLoginRoute(
  role: MemberRole,
  requestedRedirect?: string,
): "/admin" | "/cashier" | "/kds" | "/floor" | null {
  if (role === "customer") {
    return null;
  }
  if (requestedRedirect && ALLOWED_STAFF_REDIRECTS.has(requestedRedirect)) {
    if (
      role === "admin" ||
      (role === "kitchen" && requestedRedirect === "/kds") ||
      (role === "cashier" && requestedRedirect === "/cashier") ||
      ((role === "floor" || role === "cashier") && requestedRedirect === "/floor")
    ) {
      return requestedRedirect as "/admin" | "/cashier" | "/kds" | "/floor";
    }
  }
  const fallback = getDefaultWorkspaceRoute(role);
  return fallback === "/menu" ? null : fallback;
}

function StaffPortalPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { locale } = useAppAppearance();
  const { account, isHydratingAccount, signOut, verifyMagicLink } =
    useKraveStore();
  const isAr = locale === "ar";
  const magicRedeemedRef = useRef(false);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
  const [staffPhotoFailed, setStaffPhotoFailed] = useState(false);
  const [pendingMagicToken, setPendingMagicToken] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null;
    }
    return new URLSearchParams(window.location.search).get("magic")?.trim() || null;
  });

  useEffect(() => {
    if (
      isHydratingAccount ||
      !account ||
      account.role !== "customer" ||
      !pendingMagicToken ||
      magicRedeemedRef.current
    ) {
      return;
    }
    magicRedeemedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    params.delete("magic");
    const qs = params.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`,
    );

    void (async () => {
      try {
        const res = await verifyMagicLink(pendingMagicToken, "staff");
        if (!res.ok) {
          toast.add({
            type: "error",
            title: isAr ? res.errorAr : res.errorEn,
          });
          return;
        }
        toast.add({
          type: "success",
          title: isAr
            ? `أهلا يا ${res.account.name}`
            : `Welcome, ${res.account.name}`,
        });
      } finally {
        setPendingMagicToken(null);
      }
    })();
  }, [account, isAr, isHydratingAccount, pendingMagicToken, verifyMagicLink]);

  useEffect(() => {
    if (isHydratingAccount || !account) {
      return;
    }
    const target = resolvePostLoginRoute(account.role, search.redirect);
    if (target) {
      void navigate({ to: target, replace: true });
    }
  }, [account, isHydratingAccount, navigate, search.redirect]);

  const redeemingMagic = Boolean(
    account && account.role === "customer" && pendingMagicToken,
  );

  if (isHydratingAccount || redeemingMagic) {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-5xl items-start justify-center px-5 pt-6 pb-10 sm:px-8 sm:pt-10 lg:items-center lg:py-12">
        <div className="w-full lg:grid lg:grid-cols-12 lg:overflow-hidden lg:rounded-[28px] lg:bg-card lg:shadow-card">
          <div className="hidden min-h-[600px] bg-pass p-10 lg:col-span-6 lg:flex lg:flex-col lg:justify-between">
            <Skeleton className="h-9 w-44 rounded-full bg-white/10" />
            <div className="flex flex-col gap-3">
              <Skeleton className="h-9 w-52 rounded-xl bg-white/12" />
              <Skeleton className="h-4 w-64 rounded-md bg-white/10" />
            </div>
          </div>
          <div className="flex flex-col items-center justify-start lg:col-span-6 lg:min-h-[600px] lg:px-12 lg:pt-16 lg:pb-10">
            <div className="flex w-full max-w-[368px] flex-col items-center gap-5">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-8 w-48 rounded-xl" />
              <Skeleton className="h-[46px] w-full rounded-full" />
              <Skeleton className="h-11 w-full rounded-full" />
              <Skeleton className="h-11 w-full rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (account && account.role === "customer") {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-md items-center justify-center px-5 py-10 sm:px-8">
        <div className="flex w-full flex-col items-center gap-5 text-center lg:rounded-[28px] lg:bg-card lg:p-10 lg:shadow-card">
          <div className="flex size-13 items-center justify-center rounded-2xl bg-primary/12 text-primary-ink">
            <AppIcon icon={LockIcon} size={23} />
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground rtl:leading-[1.3]">
              {isAr ? "هذه البوابة لطاقم العمل فقط" : "Staff access required"}
            </h1>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {isAr
                ? `أنت مسجل حاليا بحساب (${account.email}) كضيف. اطلب من مدير كريف تفعيل صلاحية الطاقم، أو بدّل لحساب طاقم.`
                : `You're signed in as ${account.email} (guest account). Ask a Krave manager to enable staff access, or switch to a staff account.`}
            </p>
          </div>
          <div className="mt-1 flex w-full flex-col gap-2.5 sm:flex-row">
            <Link
              to="/menu"
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "h-11 w-full rounded-full font-bold sm:flex-1",
              )}
            >
              <span>{isAr ? "العودة للمنيو" : "Back to Menu"}</span>
              <AppIcon
                icon={ArrowRight02Icon}
                data-icon="inline-end"
                mirrorInRtl
              />
            </Link>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => setConfirmSwitchOpen(true)}
              className="h-11 w-full rounded-full bg-secondary/80 font-bold text-foreground hover:bg-secondary sm:flex-1"
            >
              <AppIcon icon={Logout01Icon} size={15} data-icon="inline-start" />
              <span>{isAr ? "تبديل الحساب" : "Switch Account"}</span>
            </Button>
          </div>
          <Link
            to="/account"
            className="text-xs font-bold text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
          >
            {isAr ? "افتح صفحة حسابي" : "Go to my guest account"}
          </Link>
        </div>

        <SignOutConfirmDialog
          open={confirmSwitchOpen}
          onOpenChange={setConfirmSwitchOpen}
          onConfirm={() => {
            void signOut();
          }}
          variant="account"
          accountEmail={account.email}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-5xl items-start justify-center px-5 pt-6 pb-10 sm:px-8 sm:pt-10 lg:items-center lg:py-12">
      <div className="w-full lg:grid lg:grid-cols-12 lg:overflow-hidden lg:rounded-[28px] lg:bg-card lg:shadow-card">
        {/* Full-Bleed Open-Fire Kitchen Pass Photography Panel (Desktop Split Only, matches /account 600px height) */}
        <div className="relative hidden min-h-[600px] flex-col justify-between overflow-hidden bg-pass p-10 text-pass-foreground lg:col-span-6 lg:flex">
          {!staffPhotoFailed ? (
            <img
              src="/images/krave-open-fire-pass.jpg"
              alt=""
              aria-hidden="true"
              decoding="async"
              fetchPriority="high"
              onError={() => setStaffPhotoFailed(true)}
              className="pointer-events-none absolute inset-0 size-full object-cover object-center"
            />
          ) : null}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-[#120f0d]/85 via-[#120f0d]/42 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#120f0d]/90 via-[#120f0d]/50 to-transparent"
          />

          <div className="relative z-10 flex items-center gap-2.5">
            <KraveMark variant="badge" className="size-8 rounded-lg shadow-md" />
            <div>
              <div className="text-sm font-bold tracking-tight text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.45)]">
                Krave Staff OS
              </div>
              <div className="text-xs font-bold tracking-wider text-hero-accent uppercase [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">
                {isAr ? "كريف · المعادي" : "Krave · Maadi"}
              </div>
            </div>
          </div>

          <div className="relative z-10 flex flex-col gap-2.5">
            <h2 className="text-3xl font-bold tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.45)] rtl:leading-[1.3]">
              {isAr ? "بوابة فريق العمل." : "Team Workspace."}
            </h2>
            <p className="max-w-xs text-xs leading-relaxed text-white/85 [text-shadow:0_1px_8px_rgba(0,0,0,0.45)]">
              {isAr
                ? "سجّل دخولك بحسابك المعتمد للوصول مباشرة إلى مساحة عملك."
                : "Sign in with your authorized team account to access your workspace."}
            </p>
          </div>
        </div>

        {/* Clean Borderless Sign-In Column, Open Mobile Canvas & Symmetric Top-Right Handoff */}
        <div className="relative flex flex-col items-center justify-start lg:col-span-6 lg:min-h-[600px] lg:px-12 lg:pt-16 lg:pb-10">
          <div className="mb-7 flex w-full max-w-[368px] items-center justify-end text-xs text-muted-foreground lg:absolute lg:top-6 lg:end-7 lg:mb-0 lg:w-auto lg:max-w-none">
            <span>{isAr ? "زائر مش من الطاقم؟" : "Dining as a guest?"}</span>
            <Link
              to="/account"
              className="ms-1.5 font-bold text-primary-ink underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
            >
              {isAr ? "دخول الضيوف" : "Guest sign in"}
            </Link>
          </div>

          <div className="flex w-full max-w-[368px] flex-col gap-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <KraveMark variant="badge" className="size-10 rounded-xl" />
              <h1 className="text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-[1.7rem] rtl:leading-[1.32]">
                {isAr ? "تسجيل دخول الطاقم" : "Staff Sign In"}
              </h1>
            </div>

            <PasswordlessAuthCard
              returnPath="/staff"
              onAuthenticated={(name) => {
                toast.add({
                  type: "success",
                  title: isAr ? `أهلا يا ${name}` : `Welcome, ${name}`,
                });
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface RawStaffSearchInput {
  readonly redirect?: unknown;
}

export const Route = createFileRoute("/staff")({
  validateSearch: (search: RawStaffSearchInput): StaffRouteSearch => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: StaffPortalPage,
});
