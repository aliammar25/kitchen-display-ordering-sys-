/** FlameLink kitchen pass command bar. */
import { Link } from "@tanstack/react-router";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowLeft02Icon,
  Globe02Icon,
  HistoryIcon,
  Logout01Icon,
  Menu01Icon,
  VolumeHighIcon,
  VolumeOffIcon,
} from "@/components/icons";
import type { DishStation } from "@/data/catalog/menu-catalog";
import {
  formatShortDuration,
  KDS_STATIONS,
  STATION_META,
} from "@/features/kds/kds-helpers";
import { KdsWallClock } from "@/features/kds/KdsTicketTimers";
import { cn } from "@/lib/utils";
import { handleTabListKeyDown } from "@/lib/aria-tabs";

export type KdsWorkspaceView = "tickets" | "stock";

export interface KdsCommandBarProps {
  readonly activeView: KdsWorkspaceView;
  readonly onActiveViewChange: (view: KdsWorkspaceView) => void;
  readonly stationFilter: DishStation | "all";
  readonly onStationFilterChange: (station: DishStation | "all") => void;
  readonly onHighlightedDishIdChange: (dishId: string | null) => void;
  readonly activeOrderCount: number;
  readonly hasMoreActiveOrders: boolean;
  readonly soldOutCount: number;
  readonly servedOrderCount: number;
  readonly hasMoreServedOrders: boolean;
  readonly isKdsActionPending: boolean;
  readonly stationPendingCounts: Readonly<Record<DishStation | "all", number>>;
  readonly showRecentlyFulfilled: boolean;
  readonly onShowRecentlyFulfilledChange: (next: boolean) => void;
  readonly averageBumpMs: number | null;
  readonly ticketDensity: "comfortable" | "compact";
  readonly onToggleTicketDensity: () => void;
  readonly onRecallLast: () => void;
  readonly chimeEnabled: boolean;
  readonly onChimeEnabledChange: (next: boolean) => void;
  readonly isAdmin: boolean;
  readonly isAr: boolean;
  readonly roleMeta: { readonly labelEn: string; readonly labelAr: string };
  readonly onLocaleChange: (next: "en" | "ar") => void;
  readonly onRequestEndShift: () => void;
}

export function KdsCommandBar({
  activeView,
  onActiveViewChange,
  stationFilter,
  onStationFilterChange,
  onHighlightedDishIdChange,
  activeOrderCount,
  hasMoreActiveOrders,
  soldOutCount,
  servedOrderCount,
  hasMoreServedOrders,
  isKdsActionPending,
  stationPendingCounts,
  showRecentlyFulfilled,
  onShowRecentlyFulfilledChange,
  averageBumpMs,
  ticketDensity,
  onToggleTicketDensity,
  onRecallLast,
  chimeEnabled,
  onChimeEnabledChange,
  isAdmin,
  isAr,
  roleMeta,
  onLocaleChange,
  onRequestEndShift,
}: KdsCommandBarProps) {
  return (
      <header className="sticky top-0 z-30 bg-pass-surface px-3 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-2 shadow-sm sm:px-4">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="inline-flex h-8 items-center gap-1.5">
              <KraveMark className="size-6 rounded-md" />
              <span className="hidden text-xs font-bold tracking-tight text-white 2xl:inline">
                FlameLink
              </span>
            </div>

            <div
              role="tablist"
              aria-label={isAr ? "وضع التشغيل" : "KDS workspace"}
              onKeyDown={(event) =>
                handleTabListKeyDown(event, activeView === "tickets" ? 0 : 1, 2, isAr, (index) =>
                  onActiveViewChange(index === 0 ? "tickets" : "stock"),
                )
              }
              className="inline-flex h-8 items-center gap-0.5 rounded-full bg-pass p-0.5"
            >
              <button
                type="button"
                role="tab"
                id="kds-tab-tickets"
                aria-controls="kds-panel"
                tabIndex={activeView === "tickets" ? 0 : -1}
                aria-selected={activeView === "tickets"}
                onClick={() => onActiveViewChange("tickets")}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors",
                  activeView === "tickets"
                    ? "bg-white text-pass"
                    : "text-zinc-300 hover:bg-white/8 hover:text-white",
                )}
              >
                <span>{isAr ? "المطبخ" : "Pass"}</span>
                <span
                  className={cn(
                    "inline-block min-w-[2ch] text-center tabular-price",
                    activeView === "tickets"
                      ? "text-pass/70"
                      : "text-zinc-400",
                  )}
                >
                  {activeOrderCount}{hasMoreActiveOrders ? "+" : ""}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="kds-tab-stock"
                aria-controls="kds-panel"
                tabIndex={activeView === "stock" ? 0 : -1}
                aria-selected={activeView === "stock"}
                onClick={() => onActiveViewChange("stock")}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors",
                  activeView === "stock"
                    ? "bg-destructive text-white"
                    : soldOutCount > 0
                      ? "text-primary hover:bg-white/8"
                      : "text-zinc-300 hover:bg-white/8 hover:text-white",
                )}
              >
                <span>{isAr ? "النواقص" : "Stock"}</span>
                <span
                  className={cn(
                    "inline-block min-w-[2ch] text-center tabular-price",
                    activeView === "stock"
                      ? "text-white/80"
                      : soldOutCount > 0
                        ? "text-primary"
                        : "text-zinc-500",
                  )}
                >
                  {soldOutCount}
                </span>
              </button>
            </div>
          </div>

          {activeView === "tickets" ? (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-pass p-0.5">
              {KDS_STATIONS.map((station) => {
                const selected = stationFilter === station;
                const meta = STATION_META[station];
                const pendingCount = stationPendingCounts[station];
                return (
                  <button
                    key={station}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      onStationFilterChange(station);
                      onHighlightedDishIdChange(null);
                    }}
                    className={cn(
                      "relative inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors",
                      selected
                        ? "bg-white/14 text-white"
                        : "text-zinc-400 hover:bg-white/6 hover:text-zinc-100",
                    )}
                  >
                    <span
                      className={cn("size-1.5 rounded-full", meta.dot)}
                    />
                    <span>{isAr ? meta.ar : meta.en}</span>
                    <span
                      className={cn(
                        "inline-block min-w-[1.125rem] text-center text-xs tabular-price transition-colors duration-150",
                        pendingCount === 0 ? "text-zinc-600" : "text-primary",
                      )}
                    >
                      {pendingCount}
                    </span>
                  </button>
                );
              })}

              {servedOrderCount > 0 ? (
                <button
                  type="button"
                  aria-pressed={showRecentlyFulfilled}
                  onClick={() => onShowRecentlyFulfilledChange(!showRecentlyFulfilled)}
                  title={
                    isAr
                      ? "عرض التذاكر اللي اتنفذت مؤخرا فقط"
                      : "Show only recently fulfilled tickets"
                  }
                  className={cn(
                    "ms-1 inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-bold tabular-price transition-colors",
                    showRecentlyFulfilled
                      ? "bg-status-ready text-white"
                      : "text-pass-muted hover:bg-white/8 hover:text-white",
                  )}
                >
                  <span>
                    {isAr ? "اتنفذت مؤخرا" : "Recently fulfilled"}
                  </span>
                  <span className="inline-block min-w-[2.5ch] text-center">
                    ({servedOrderCount}{hasMoreServedOrders ? "+" : ""})
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center gap-2">
            {averageBumpMs !== null ? (
              <span
                title={isAr ? "متوسط وقت التحضير" : "Average bump time"}
                className="hidden items-center gap-1 px-1 text-xs font-bold text-zinc-300 tabular-price 2xl:inline-flex"
              >
                <span className="font-normal text-pass-muted">
                  {isAr ? "متوسط" : "AVG"}
                </span>
                <bdi dir="ltr">{formatShortDuration(averageBumpMs)}</bdi>
              </span>
            ) : null}

            <KdsWallClock isAr={isAr} />

            <button
              type="button"
              aria-pressed={ticketDensity === "compact"}
              onClick={onToggleTicketDensity}
              title={
                isAr
                  ? "عرض مضغوط للتذاكر (أكثر تذاكر في الشاشة)"
                  : "Compact ticket layout (more tickets on screen)"
              }
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors",
                ticketDensity === "compact"
                  ? "bg-white/14 text-white"
                  : "text-pass-muted hover:bg-white/8 hover:text-white",
              )}
            >
              <AppIcon icon={Menu01Icon} size={13} />
              <span className="hidden 2xl:inline">
                {isAr ? "مضغوط" : "Compact"}
              </span>
            </button>

            <button
              type="button"
              disabled={isKdsActionPending || (servedOrderCount === 0 && !hasMoreServedOrders)}
              onClick={onRecallLast}
              title={isAr ? "استرجاع آخر أوردر (Z)" : "Recall last bumped (Z)"}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-primary/15 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/25 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-white/30"
            >
              <AppIcon icon={HistoryIcon} size={13} />
              <span className="hidden 2xl:inline">
                {isAr ? "استرجاع" : "Recall"}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={chimeEnabled}
              aria-label={
                chimeEnabled
                  ? isAr
                    ? "كتم صوت الجرس"
                    : "Mute new-order chime"
                  : isAr
                    ? "تشغيل صوت الجرس"
                    : "Unmute new-order chime"
              }
              title={
                chimeEnabled
                  ? isAr
                    ? "الجرس مفعّل للأوردرات الجديدة (M)"
                    : "Chime on new order (M)"
                  : isAr
                    ? "صامت (M)"
                    : "Muted (M)"
              }
              onClick={() => onChimeEnabledChange(!chimeEnabled)}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-full transition-colors",
                chimeEnabled
                  ? "bg-white/8 text-zinc-200 hover:bg-white/14"
                  : "bg-primary/15 text-primary hover:bg-primary/25",
              )}
            >
              <AppIcon
                icon={chimeEnabled ? VolumeHighIcon : VolumeOffIcon}
                size={14}
              />
            </button>

            {isAdmin ? (
              <>
                <Link
                  to="/admin"
                  className="inline-flex h-8 items-center rounded-full bg-primary/15 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/25"
                >
                  {isAr ? "الإدارة" : "Admin"}
                </Link>
                <Link
                  to="/cashier"
                  className="inline-flex h-8 items-center rounded-full bg-white/8 px-3 text-xs font-bold text-zinc-200 transition-colors hover:bg-white/14 hover:text-white"
                >
                  {isAr ? "الكاشير" : "Cashier"}
                </Link>
              </>
            ) : (
              <span className="hidden items-center gap-1.5 px-1 text-xs font-bold text-primary xl:inline-flex">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                <span>{isAr ? roleMeta.labelAr : roleMeta.labelEn}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => onLocaleChange(isAr ? "en" : "ar")}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/8 px-3 text-xs font-bold text-zinc-200 transition-colors hover:bg-white/14 hover:text-white"
            >
              <AppIcon icon={Globe02Icon} size={13} />
              <span>{isAr ? "EN" : "AR"}</span>
            </button>

            <button
              type="button"
              onClick={() => onRequestEndShift()}
              title={isAr ? "إنهاء الشيفت" : "End Shift"}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/8 px-3 text-xs font-bold text-zinc-300 transition-colors hover:bg-destructive/20 hover:text-white"
            >
              <AppIcon icon={Logout01Icon} size={13} />
              <span className="hidden lg:inline">
                {isAr ? "خروج" : "End Shift"}
              </span>
            </button>

            <Link
              to="/"
              title={isAr ? "الخروج لصالة الضيوف" : "Guest Menu"}
              className="inline-flex size-8 items-center justify-center rounded-full bg-white/8 text-xs font-bold text-zinc-300 transition-colors hover:bg-white/14 hover:text-white"
            >
              <AppIcon icon={ArrowLeft02Icon} size={13} mirrorInRtl />
            </Link>
          </div>
        </div>
      </header>
  );
}
