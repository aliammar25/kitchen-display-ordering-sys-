/** Apple Card-Shaped Floating Mobile Menu Overlay: the blurred scrim, the dismissible dim layer and the navigation sheet itself. */
import { Link } from "@tanstack/react-router";
import type { RefObject } from "react";
import type { AppLocale } from "@/app/locale-context";
import type { UserAccount } from "@/domain/contracts";
import { formatTableDisplayName } from "@/domain/display-name";
import { KraveWordmark } from "@/components/brand/KraveWordmark";
import { AppIcon, Cancel01Icon, ShoppingBag01Icon, UserCircleIcon } from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { buttonVariants } from "@/components/ui/button";
import { NAV_ITEMS, type NavItem } from "@/components/layout/app-shell-nav";
import { MobileStaffLinks } from "@/features/staff/StaffNavChip";
import { cn } from "@/lib/utils";

interface MobileMenuOverlayProps {
  readonly open: boolean;
  readonly locale: AppLocale;
  readonly isAr: boolean;
  readonly account: UserAccount | null;
  readonly tableNumber: string | null;
  readonly isJoined: boolean;
  readonly cartItemCount: number;
  readonly hasUnavailableInBag: boolean;
  readonly formattedCartBadge: string;
  readonly accountReturnRedirect: string | undefined;
  readonly isTableRoute: boolean;
  readonly dialogRef: RefObject<HTMLDivElement | null>;
  readonly closeBtnRef: RefObject<HTMLButtonElement | null>;
  readonly isRouteActive: (to: NavItem["to"]) => boolean;
  readonly onClose: () => void;
  readonly onOpenBag: () => void;
}

export function MobileMenuOverlay({
  open,
  locale,
  isAr,
  account,
  tableNumber,
  isJoined,
  cartItemCount,
  hasUnavailableInBag,
  formattedCartBadge,
  accountReturnRedirect,
  isTableRoute,
  dialogRef,
  closeBtnRef,
  isRouteActive,
  onClose,
  onOpenBag,
}: MobileMenuOverlayProps) {
  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 backdrop-blur-xs lg:hidden"
        />
      ) : null}

      {open ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/30 lg:hidden"
        />
      ) : null}

      {open ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? "القائمة الرئيسية" : "Navigation menu"}
          className="fixed inset-x-4 top-[calc(1rem+env(safe-area-inset-top,0px))] z-50 mx-auto max-h-[calc(100svh-2rem)] max-w-sm overflow-y-auto overscroll-contain rounded-[28px] border border-border bg-card p-6 shadow-2xl"
        >
          <div className="flex items-center justify-between pb-4">
            <div className="flex items-center gap-2.5">
              <KraveWordmark locale={locale} className="h-6" />
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label={isAr ? "إغلاق" : "Close"}
              onClick={onClose}
              className="flex size-10 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors duration-150 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary"
            >
              <AppIcon icon={Cancel01Icon} size={18} />
            </button>
          </div>

          <div className="border-t border-border py-5">
            <nav className="flex flex-col gap-3">
              {NAV_ITEMS.map((item) => {
                const active = isRouteActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onClose}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-1 py-0.5 text-2xl font-bold tracking-tight outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/40",
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="inline-block h-0.5 w-5 rounded-full bg-primary"
                      />
                    ) : null}
                    <span>{isAr ? item.labelAr : item.labelEn}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <MobileStaffLinks onNavigate={onClose} />

          {cartItemCount > 0 && !isTableRoute ? (
            <div className="border-t border-border py-3.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBag();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-2xl bg-surface-tint px-3.5 py-2.5 text-sm font-bold text-foreground transition-colors hover:bg-secondary"
              >
                <span className="inline-flex items-center gap-2">
                  <AppIcon icon={ShoppingBag01Icon} size={16} />
                  <span>{isAr ? "عرض السلة" : "View Bag"}</span>
                </span>
                <span
                  className={cn(
                    "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-bold tabular-price",
                    hasUnavailableInBag
                      ? "bg-destructive text-white"
                      : "bg-primary text-primary-foreground",
                  )}
                >
                  {formattedCartBadge}
                </span>
              </button>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            <Link
              to="/account"
              search={
                accountReturnRedirect
                  ? { redirect: accountReturnRedirect }
                  : undefined
              }
              onClick={onClose}
              className="inline-flex min-w-0 items-center gap-2 text-sm font-normal text-foreground"
            >
              {account ? (
                <>
                  <AvatarDot
                    avatarId={account.avatarId}
                    name={account.name}
                    firstName={account.firstName}
                    lastName={account.lastName}
                    mode={account.avatarStyle ?? "face"}
                    imageUrl={account.avatarImageUrl}
                    size="sm"
                  />
                  <span className="truncate">
                    {formatTableDisplayName(account.name, 18)}
                  </span>
                </>
              ) : (
                <>
                  <AppIcon icon={UserCircleIcon} size={18} />
                  <span className="truncate">
                    {isAr ? "حسابي" : "Account"}
                  </span>
                </>
              )}
            </Link>

            <Link
              to="/table"
              onClick={onClose}
              className={buttonVariants({ variant: "default", size: "sm" })}
            >
              {isJoined
                ? isAr
                  ? `ترابيزة ${tableNumber ?? ""}`
                  : `Table ${tableNumber ?? ""}`
                : isAr
                  ? "انضم للترابيزة"
                  : "Join Table"}
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}
