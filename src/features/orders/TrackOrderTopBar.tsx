/** Contextual navigation bar at the top of live order tracking pages. */
import { Link } from "@tanstack/react-router";
import { AppIcon, ArrowLeft02Icon } from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import type { MemberRole } from "@/domain/contracts";
import {
  getAllowedWorkspacesForRole,
  getDefaultWorkspaceRoute,
} from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

export function TrackOrderTopBar({
  role,
  isAr,
}: {
  readonly role: MemberRole | undefined;
  readonly isAr: boolean;
}) {
  const isStaff = Boolean(role && role !== "customer");

  return (
    <div
      data-no-print="true"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {isStaff && role ? (
          <>
            <Link
              to={getDefaultWorkspaceRoute(role)}
              className={cn(
                buttonVariants({ variant: "default", size: "sm" }),
                "rounded-full font-bold",
              )}
            >
              <AppIcon
                icon={ArrowLeft02Icon}
                data-icon="inline-start"
                mirrorInRtl
              />
              <span>
                {role === "admin"
                  ? isAr
                    ? "العودة للوحة الإدارة"
                    : "Back to Admin"
                  : role === "cashier"
                    ? isAr
                      ? "العودة للكاشير"
                      : "Back to Cashier POS"
                    : role === "floor"
                      ? isAr
                        ? "العودة للصالة"
                        : "Back to Floor"
                      : isAr
                        ? "العودة للمطبخ"
                        : "Back to Kitchen KDS"}
              </span>
            </Link>
            {getAllowedWorkspacesForRole(role)
              .filter((ws) => ws.to !== getDefaultWorkspaceRoute(role))
              .map((ws) => (
                <Link
                  key={ws.to}
                  to={ws.to}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "rounded-full text-xs font-bold",
                  )}
                >
                  {isAr ? ws.labelAr : ws.labelEn}
                </Link>
              ))}
          </>
        ) : (
          <Link
            to="/track"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "rounded-full",
            )}
          >
            <AppIcon
              icon={ArrowLeft02Icon}
              data-icon="inline-start"
              mirrorInRtl
            />
            <span>{isAr ? "متابعة الطلب" : "Order Tracker"}</span>
          </Link>
        )}
      </div>

      <Link
        to="/table"
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "rounded-full",
        )}
      >
        <span>{isAr ? "جلسة الترابيزة" : "Table Session"}</span>
      </Link>
    </div>
  );
}
