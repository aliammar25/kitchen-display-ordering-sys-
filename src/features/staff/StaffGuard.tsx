/** Frontend route guard for staff consoles (`/kds`, `/cashier`, `/admin`). */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  LockIcon,
  Logout01Icon,
} from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { MemberRole } from "@/domain/contracts";
import {
  getDefaultWorkspaceRoute,
  STAFF_ROLE_META,
} from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

interface StaffGuardProps {
  readonly allowedRoles: ReadonlyArray<MemberRole>;
  readonly surface?: "warm" | "dark-pass";
  readonly children: ReactNode;
}

export function StaffGuard({
  allowedRoles,
  surface = "warm",
  children,
}: StaffGuardProps) {
  const { locale } = useAppAppearance();
  const { account, isHydratingAccount, signOut } = useKraveStore();
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const isAr = locale === "ar";
  const isDarkPass = surface === "dark-pass";

  useEffect(() => {
    if (!isHydratingAccount && !account && pathname !== "/staff") {
      void navigate({
        to: "/staff",
        search: { redirect: pathname },
        replace: true,
      });
    }
  }, [account, isHydratingAccount, navigate, pathname]);

  if (isHydratingAccount || !account) {
    return (
      <div
        data-surface={isDarkPass ? "dark-pass" : undefined}
        className={cn(
          "flex min-h-dvh items-center justify-center px-4 py-12",
          isDarkPass
            ? "bg-pass text-pass-foreground"
            : "bg-background text-foreground",
        )}
      >
        <div className="flex w-full max-w-md flex-col gap-3">
          <Skeleton className="h-10 w-44 rounded-full" />
          <Skeleton className="h-44 w-full rounded-[24px]" />
          <Skeleton className="h-24 w-full rounded-[24px]" />
        </div>
      </div>
    );
  }

  const currentRole = account.role ?? "customer";
  if (!allowedRoles.includes(currentRole)) {
    const roleMeta = STAFF_ROLE_META[currentRole];
    const fallbackRoute = getDefaultWorkspaceRoute(currentRole);

    return (
      <div
        data-surface={isDarkPass ? "dark-pass" : undefined}
        className={cn(
          "flex min-h-dvh items-center justify-center px-4 py-12",
          isDarkPass
            ? "bg-pass text-pass-foreground"
            : "bg-background text-foreground",
        )}
      >
        <div
          className={cn(
            "flex w-full max-w-md flex-col items-center gap-5 text-center",
            isDarkPass
              ? "rounded-[28px] bg-pass-surface p-7 text-white shadow-card"
              : "lg:rounded-[28px] lg:bg-card lg:p-10 lg:shadow-card",
          )}
        >
          <div className="flex size-13 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <AppIcon icon={LockIcon} size={23} />
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight rtl:leading-[1.3]">
              {isAr ? "لا توجد صلاحية لهذا القسم" : "Workspace access restricted"}
            </h1>
            <p
              className={cn(
                "text-sm leading-relaxed",
                isDarkPass ? "text-zinc-400" : "text-muted-foreground",
              )}
            >
              {isAr
                ? `حسابك الحالي (${account.email}) مسجل بصلاحية "${roleMeta.labelAr}" ولا يمكنه فتح هذه الشاشة.`
                : `Your current account (${account.email}) has the "${roleMeta.labelEn}" role and cannot open this workspace.`}
            </p>
          </div>
          <div className="mt-1 flex w-full flex-col gap-2.5 sm:flex-row">
            <Link
              to={fallbackRoute}
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "h-11 w-full rounded-full font-bold sm:flex-1",
              )}
            >
              <span>
                {currentRole === "customer"
                  ? isAr
                    ? "العودة للمنيو"
                    : "Back to Menu"
                  : isAr
                    ? `افتح شاشة ${roleMeta.labelAr}`
                    : `Open ${roleMeta.labelEn} Workspace`}
              </span>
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
              className={cn(
                "h-11 w-full rounded-full font-bold sm:flex-1",
                isDarkPass
                  ? "bg-white/10 text-white hover:bg-white/15"
                  : "bg-secondary/80 text-foreground hover:bg-secondary",
              )}
              onClick={() => {
                void navigate({
                  to: "/staff",
                  search:
                    currentRole === "customer"
                      ? { redirect: undefined }
                      : { redirect: pathname },
                  replace: true,
                }).finally(() => signOut());
              }}
            >
              <AppIcon icon={Logout01Icon} size={15} data-icon="inline-start" />
              <span>
                {isAr ? "تبديل حساب الطاقم" : "Switch Staff Account"}
              </span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
