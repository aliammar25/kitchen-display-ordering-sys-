/** Customer Account page (`/account`). */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  Calendar03Icon,
  Call02Icon,
  FavouriteIcon,
  HistoryIcon,
  Logout01Icon,
  Settings02Icon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { selectMyOrders } from "@/domain/contracts";
import { formatEgyptianMobileDisplay } from "@/domain/phone";
import { AccountAuthGate } from "@/features/account/AccountAuthGate";
import { AccountFavoritesTab } from "@/features/account/AccountFavoritesTab";
import { AccountOrdersTab } from "@/features/account/AccountOrdersTab";
import { AccountReservationsSection } from "@/features/account/AccountReservationsSection";
import { AccountSettingsTab } from "@/features/account/AccountSettingsTab";
import { SignOutConfirmDialog } from "@/features/auth/SignOutConfirmDialog";
import {
  getAllowedWorkspacesForRole,
  getDefaultWorkspaceRoute,
  STAFF_ROLE_META,
} from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

type AccountTabId = "favorites" | "reservations" | "history" | "settings";

const CUSTOMER_FORBIDDEN_REDIRECT_PREFIXES = [
  "/account",
  "/staff",
  "/admin",
  "/cashier",
  "/kds",
] as const;

function getSafeRedirectPath(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  const pathOnly = trimmed.split(/[?#]/)[0] ?? "";
  for (const forbidden of CUSTOMER_FORBIDDEN_REDIRECT_PREFIXES) {
    if (pathOnly === forbidden || pathOnly.startsWith(`${forbidden}/`)) {
      return null;
    }
  }
  return trimmed;
}

function AccountPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { locale } = useAppAppearance();
  const {
    isHydratingAccount,
    activeSessionId,
    menuDishes,
    account,
    session,
    favoriteDishIds,
    orders,
    reservations,
    signOut,
    deleteAccount,
    updateAccountPreferences,
    cancelReservation,
    reorderFromOrder,
  } = useKraveStore();
  const isAr = locale === "ar";
  const [selectedTab, setSelectedTab] = useState<AccountTabId | null>(null);
  const [signOutDialogOpen, setSignOutDialogOpen] = useState(false);

  const favoriteDishes = menuDishes.filter((dish) =>
    favoriteDishIds.includes(dish.id),
  );

  if (isHydratingAccount) {
    return (
      <div className="mx-auto grid min-h-[calc(100dvh-7rem)] max-w-5xl grid-cols-1 content-start gap-8 px-4 pt-6 pb-16 sm:px-6 sm:pt-10 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-3">
          <Skeleton className="h-16 w-full rounded-[24px]" />
          <Skeleton className="h-44 w-full rounded-[24px]" />
        </div>
        <div className="flex flex-col gap-4 lg:col-span-9">
          <Skeleton className="h-80 w-full rounded-[24px]" />
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <AccountAuthGate
        isAr={isAr}
        safeRedirect={getSafeRedirectPath(search.redirect)}
        onAuthenticated={() => setSelectedTab(null)}
        onNavigate={(to) => {
          void navigate({ to });
        }}
      />
    );
  }

  const myOrders = selectMyOrders(orders, {
    memberId: account.id,
    isJoined: session.isJoined,
    activeSessionId,
    tableNumber: session.tableNumber,
  });

  const explicitSearchTab: AccountTabId | null =
    search.tab === "favorites" ||
    search.tab === "reservations" ||
    search.tab === "history" ||
    search.tab === "settings"
      ? search.tab
      : null;
  const smartInitialTab: AccountTabId =
    explicitSearchTab ??
    (favoriteDishes.length > 0
      ? "favorites"
      : myOrders.length > 0
        ? "history"
        : reservations.length > 0
          ? "reservations"
          : "settings");
  const activeTab: AccountTabId = selectedTab ?? smartInitialTab;

  const navTabs: ReadonlyArray<{
    readonly id: AccountTabId;
    readonly icon: typeof FavouriteIcon;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly count?: number;
  }> = [
    {
      id: "history",
      icon: HistoryIcon,
      labelEn: "Order History",
      labelAr: "سجل الطلبات",
      count: myOrders.length,
    },
    {
      id: "favorites",
      icon: FavouriteIcon,
      labelEn: "Favorites",
      labelAr: "المفضلة",
      count: favoriteDishes.length,
    },
    {
      id: "reservations",
      icon: Calendar03Icon,
      labelEn: "Reservations",
      labelAr: "الحجوزات",
      count: reservations.length,
    },
    {
      id: "settings",
      icon: Settings02Icon,
      labelEn: "Profile & Settings",
      labelAr: "الملف والإعدادات",
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <aside className="flex flex-col gap-5 lg:sticky lg:top-24 lg:col-span-3">
          <div className="flex w-full min-w-0 items-center justify-between gap-3 lg:flex-col lg:items-start">
            <div className="flex w-full min-w-0 items-center gap-3">
              <AvatarDot
                avatarId={account.avatarId}
                name={account.name}
                firstName={account.firstName}
                lastName={account.lastName}
                mode={account.avatarStyle ?? "face"}
                imageUrl={account.avatarImageUrl}
                size="md"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <h1
                  title={account.name}
                  className="truncate text-lg font-bold tracking-tight text-foreground"
                >
                  {account.name}
                </h1>
                <span
                  title={account.email}
                  className="truncate text-xs text-muted-foreground"
                >
                  {account.email}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 rounded-full text-xs text-muted-foreground hover:text-foreground lg:hidden"
              onClick={() => setSignOutDialogOpen(true)}
            >
              <AppIcon icon={Logout01Icon} size={15} data-icon="inline-start" />
              <span>{isAr ? "خروج" : "Sign Out"}</span>
            </Button>
          </div>

          {account.role && account.role !== "customer" ? (
            <div className="flex flex-col gap-2.5 rounded-2xl bg-primary/8 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-ink">
                  <span className="size-2 rounded-full bg-primary" />
                  <span>
                    {isAr
                      ? STAFF_ROLE_META[account.role].labelAr
                      : STAFF_ROLE_META[account.role].labelEn}
                  </span>
                </span>
                <Link
                  to={getDefaultWorkspaceRoute(account.role)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink hover:underline"
                >
                  <span>{isAr ? "فتح" : "Open"}</span>
                  <AppIcon icon={ArrowRight02Icon} size={13} mirrorInRtl />
                </Link>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {getAllowedWorkspacesForRole(account.role).map((ws) => (
                  <Link
                    key={ws.to}
                    to={ws.to}
                    className="inline-flex items-center rounded-full bg-card px-3 py-1 text-xs font-bold text-foreground shadow-2xs transition-colors hover:text-primary-ink"
                  >
                    {isAr ? ws.labelAr : ws.labelEn}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          {account.phone || account.dietaryNote.trim() ? (
            <div className="hidden flex-col gap-1.5 text-xs text-muted-foreground lg:flex">
              {account.phone ? (
                <span className="inline-flex items-center gap-1.5 tabular-price">
                  <AppIcon icon={Call02Icon} size={13} />
                  <bdi dir="ltr">
                    {formatEgyptianMobileDisplay(account.phone)}
                  </bdi>
                </span>
              ) : null}
              {account.dietaryNote.trim() ? (
                <span
                  title={account.dietaryNote.trim()}
                  className="inline-flex max-w-full items-center gap-1.5 text-xs font-normal text-primary-ink"
                >
                  <AppIcon icon={Alert02Icon} size={13} className="shrink-0" />
                  <span className="min-w-0 truncate">
                    {account.dietaryNote.trim()}
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}

          <nav
            aria-label={isAr ? "أقسام الحساب" : "Account sections"}
            className="grid grid-cols-2 gap-1.5 px-1 pb-1 lg:flex lg:flex-col lg:gap-1 lg:px-0 lg:pt-1"
          >
            {navTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setSelectedTab(tab.id)}
                  className={cn(
                    "inline-flex w-full min-w-0 items-center justify-between gap-2.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors duration-150 lg:w-full lg:px-3.5 lg:py-2.5 lg:text-sm",
                    isActive
                      ? "bg-foreground text-background lg:bg-secondary lg:text-foreground"
                      : "bg-surface-tint text-muted-foreground hover:bg-secondary/80 hover:text-foreground lg:bg-transparent",
                  )}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <AppIcon icon={tab.icon} size={16} />
                    <span>{isAr ? tab.labelAr : tab.labelEn}</span>
                  </span>
                  {typeof tab.count === "number" ? (
                    <bdi
                      dir="ltr"
                      className={cn(
                        "inline-block text-xs tabular-price lg:min-w-[1.5rem] lg:text-end",
                        isActive
                          ? "opacity-80 lg:text-foreground"
                          : "text-muted-foreground/80",
                      )}
                    >
                      {tab.count}
                    </bdi>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="hidden pt-2 lg:block">
            <button
              type="button"
              onClick={() => setSignOutDialogOpen(true)}
              className="inline-flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-sm font-normal text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
            >
              <AppIcon icon={Logout01Icon} size={16} />
              <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
            </button>
          </div>
        </aside>

        <div className="min-w-0 lg:col-span-9">
          {activeTab === "history" ? (
            <AccountOrdersTab
              orders={myOrders}
              locale={locale}
              isAr={isAr}
              onReorder={reorderFromOrder}
              onNavigateToTable={() => {
                void navigate({ to: "/table" });
              }}
            />
          ) : null}

          {activeTab === "favorites" ? (
            <AccountFavoritesTab
              dishes={favoriteDishes}
              locale={locale}
              isAr={isAr}
            />
          ) : null}

          {activeTab === "reservations" ? (
            <AccountReservationsSection
              reservations={reservations}
              highlightCode={search.code}
              isAr={isAr}
              onCancelReservation={cancelReservation}
            />
          ) : null}

          {activeTab === "settings" ? (
            <AccountSettingsTab
              key={account.id}
              account={account}
              isAr={isAr}
              onUpdatePreferences={updateAccountPreferences}
              onDeleteAccount={async () => {
                const ok = await deleteAccount();
                if (ok) {
                  void navigate({ to: "/", replace: true });
                }
                return ok;
              }}
            />
          ) : null}
        </div>
      </div>

      <SignOutConfirmDialog
        open={signOutDialogOpen}
        onOpenChange={setSignOutDialogOpen}
        accountEmail={account.email}
        onConfirm={() => {
          void navigate({ to: "/", replace: true }).finally(() => {
            signOut();
            toast.add({
              type: "info",
              title: isAr ? "تم تسجيل الخروج" : "Signed out",
            });
          });
        }}
      />
    </div>
  );
}

interface AccountSearchParams {
  readonly tab?: string;
  readonly code?: string;
  readonly redirect?: string;
}

interface RawAccountSearchInput {
  readonly tab?: unknown;
  readonly code?: unknown;
  readonly redirect?: unknown;
}

export const Route = createFileRoute("/account")({
  validateSearch: (raw: RawAccountSearchInput): AccountSearchParams => ({
    tab: typeof raw.tab === "string" ? raw.tab : undefined,
    code: typeof raw.code === "string" ? raw.code : undefined,
    redirect: typeof raw.redirect === "string" ? raw.redirect : undefined,
  }),
  component: AccountPage,
});
