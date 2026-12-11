/** Admin Back-Office Console (`/admin`). */
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  AppIcon,
  Calendar03Icon,
  HistoryIcon,
  Invoice02Icon,
  Menu01Icon,
  UserGroupIcon,
} from "@/components/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminAuditPanel } from "@/features/admin/AdminAuditPanel";
import {
  AdminDataBridge,
  type AdminDashboardData,
} from "@/features/admin/AdminDataBridge";
import { AdminOrdersPanel } from "@/features/admin/AdminOrdersPanel";
import { MenuManagerPanel } from "@/features/admin/MenuManagerPanel";
import { ReservationsPanel } from "@/features/admin/ReservationsPanel";
import { StaffRolesPanel } from "@/features/admin/StaffRolesPanel";
import { useNowTick } from "@/components/shared/use-now-tick";
import { getEffectiveReservationStatus } from "@/domain/reservation-engine";
import { StaffGuard } from "@/features/staff/StaffGuard";
import { StaffWorkspaceHeader } from "@/features/staff/StaffWorkspaceHeader";
import { cn } from "@/lib/utils";
import { handleTabListKeyDown } from "@/lib/aria-tabs";

type AdminTab = "orders" | "reservations" | "menu" | "staff" | "audit";

function AdminPage() {
  return (
    <StaffGuard allowedRoles={["admin"]}>
      <AdminDataBridge>
        {(data) => <AdminWorkspace data={data} />}
      </AdminDataBridge>
    </StaffGuard>
  );
}

function AdminWorkspace({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const [activeTab, setActiveTab] = useState<AdminTab>("orders");

  const activeStaffCount = data.staffMembers.filter(
    (m) => m.role !== "customer" || m.invitePendingClaim,
  ).length;
  const nowMs = useNowTick();
  const activeReservationsCount = data.reservations.filter((r) => {
    const status = getEffectiveReservationStatus(r, nowMs);
    return status === "confirmed" || status === "seated";
  }).length;

  const tabs: ReadonlyArray<{
    readonly id: AdminTab;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly icon: typeof Menu01Icon;
    readonly count?: number;
  }> = [
    {
      id: "orders",
      labelEn: "Orders & Floor",
      labelAr: "الطلبات والصالة",
      icon: Invoice02Icon,
      count: data.summary.pendingHoldCount + data.summary.activeKitchenCount,
    },
    {
      id: "reservations",
      labelEn: "Reservations",
      labelAr: "الحجوزات",
      icon: Calendar03Icon,
      count: activeReservationsCount,
    },
    {
      id: "menu",
      labelEn: "Menu Manager",
      labelAr: "إدارة المنيو",
      icon: Menu01Icon,
      count: data.allDishes.filter((d) => !d.isArchived).length,
    },
    {
      id: "staff",
      labelEn: "Staff & Roles",
      labelAr: "الطاقم والصلاحيات",
      icon: UserGroupIcon,
      count: activeStaffCount,
    },
    {
      id: "audit",
      labelEn: "Audit Log",
      labelAr: "سجل المراجعة",
      icon: HistoryIcon,
    },
  ];

  return (
    <div className="min-h-svh bg-background text-foreground">
      <StaffWorkspaceHeader
        currentPath="/admin"
        titleEn="Admin Control"
        titleAr="لوحة الإدارة"
      />

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        <div
          role="tablist"
          aria-label={isAr ? "أقسام لوحة الإدارة" : "Admin sections"}
          onKeyDown={(event) =>
            handleTabListKeyDown(
              event,
              tabs.findIndex((tab) => tab.id === activeTab),
              tabs.length,
              isAr,
              (index) => setActiveTab(tabs[index]!.id),
            )
          }
          className="grid grid-cols-2 gap-1 rounded-[22px] bg-card p-1.5 shadow-card sm:grid-cols-5"
        >
          {tabs.map((tab, tabIndex) => {
            const active = activeTab === tab.id;
            const spanClass =
              tabIndex === tabs.length - 1 ? "col-span-2 sm:col-span-1" : "";
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`admin-tab-${tab.id}`}
                aria-controls="admin-panel"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-[16px] px-2 text-xs transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-[0.98]",
                  spanClass,
                  active
                    ? "bg-foreground font-bold text-background"
                    : "font-bold text-muted-foreground hover:text-foreground",
                )}
              >
                <AppIcon icon={tab.icon} size={16} />
                <span className="max-w-full truncate leading-tight">
                  {isAr ? tab.labelAr : tab.labelEn}
                </span>
                {typeof tab.count === "number" ? (
                  <bdi
                    dir="ltr"
                    className={cn(
                      "inline-block min-w-[2ch] text-center text-[11px] tabular-price",
                      active
                        ? "text-background/75"
                        : "text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </bdi>
                ) : null}
              </button>
            );
          })}
        </div>

        <div
          id="admin-panel"
          role="tabpanel"
          aria-labelledby={`admin-tab-${activeTab}`}
          tabIndex={0}
        >
          {data.isHydrating ? (
            <div className="flex flex-col gap-3 rounded-[24px] bg-card p-5 shadow-card">
              <Skeleton className="h-6 w-52 rounded-lg" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : activeTab === "orders" ? (
            <AdminOrdersPanel data={data} />
          ) : activeTab === "reservations" ? (
            <ReservationsPanel data={data} />
          ) : activeTab === "menu" ? (
            <MenuManagerPanel data={data} />
          ) : activeTab === "staff" ? (
            <StaffRolesPanel data={data} />
          ) : (
            <AdminAuditPanel data={data} />
          )}
        </div>
      </main>
    </div>
  );
}

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});
