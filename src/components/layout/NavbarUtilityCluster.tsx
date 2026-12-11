/** Right-hand navbar utility cluster: the table bag, the language switcher, the unified account/staff pill, the contextual table CTA and the mobile menu trigger. */
import { Link } from "@tanstack/react-router";
import type { RefObject } from "react";
import type { AppLocale } from "@/app/locale-context";
import { AppIcon, Globe02Icon, Menu01Icon, QrCode01Icon, ShoppingBag01Icon } from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { DesktopAccountStaffPill } from "@/features/staff/StaffNavChip";
import { cn } from "@/lib/utils";

interface NavbarUtilityClusterProps {
  readonly isAr: boolean;
  readonly isHomeHeroNav: boolean;
  readonly locale: AppLocale;
  readonly onLocaleChange: (next: AppLocale) => void;
  readonly cartItemCount: number;
  readonly formattedCartBadge: string;
  readonly hasUnavailableInBag: boolean;
  readonly showDesktopNavbarBag: boolean;
  readonly onOpenBag: () => void;
  readonly accountReturnRedirect: string | undefined;
  readonly onStaffMenuOpenChange: (open: boolean) => void;
  readonly isJoined: boolean;
  readonly tableNumber: string;
  readonly isMenuRoute: boolean;
  readonly isTableRoute: boolean;
  readonly mobileMenuOpen: boolean;
  readonly mobileTriggerRef: RefObject<HTMLButtonElement | null>;
  readonly onOpenMobileMenu: () => void;
}

export function NavbarUtilityCluster({
  isAr,
  isHomeHeroNav,
  locale,
  onLocaleChange,
  cartItemCount,
  formattedCartBadge,
  hasUnavailableInBag,
  showDesktopNavbarBag,
  onOpenBag,
  accountReturnRedirect,
  onStaffMenuOpenChange,
  isJoined,
  tableNumber,
  isMenuRoute,
  isTableRoute,
  mobileMenuOpen,
  mobileTriggerRef,
  onOpenMobileMenu,
}: NavbarUtilityClusterProps) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      {showDesktopNavbarBag ? (
        <button
          type="button"
          onClick={onOpenBag}
          aria-label={
            isAr
              ? `سلة الطلبات (${cartItemCount})`
              : `Table bag (${cartItemCount} items)`
          }
          className={cn(
            "relative hidden size-8 shrink-0 items-center justify-center rounded-full border-0 outline-none transition-[scale,background-color,color] duration-200 ease-[var(--ease-out)] focus-visible:ring-3 focus-visible:ring-ring/40 enabled:active:scale-[0.96] lg:flex",
            isHomeHeroNav
              ? "bg-black/35 text-white backdrop-blur-md [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/50"
              : "bg-surface-tint text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary",
          )}
        >
          <AppIcon icon={ShoppingBag01Icon} size={16} />
          <span
            className={cn(
              "absolute -end-1 -top-1 flex h-4.5 min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs font-bold tabular-price ring-2 ring-background",
              hasUnavailableInBag
                ? "bg-destructive text-white"
                : "bg-primary text-primary-foreground",
            )}
          >
            {formattedCartBadge}
          </span>
        </button>
      ) : null}

      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className={cn(
          "relative size-8 rounded-full border-0 shadow-none transition-colors",
          isHomeHeroNav
            ? "bg-black/35 text-white backdrop-blur-md hover:bg-black/50 hover:text-white"
            : "bg-surface-tint text-foreground hover:bg-secondary",
        )}
        title={
          locale === "en" ? "Switch to Arabic (عربي)" : "Switch to English (EN)"
        }
        aria-label={locale === "en" ? "Switch to Arabic" : "Switch to English"}
        onClick={() => onLocaleChange(locale === "en" ? "ar" : "en")}
      >
        <AppIcon icon={Globe02Icon} size={20} />
        <span className="pointer-events-none absolute -bottom-0.5 -end-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[9px] leading-none font-bold text-background ring-2 ring-background">
          {locale === "en" ? "ع" : "EN"}
        </span>
      </Button>

      <DesktopAccountStaffPill
        isHomeHeroNav={isHomeHeroNav}
        accountReturnRedirect={accountReturnRedirect}
        onOpenChange={onStaffMenuOpenChange}
      />

      {isJoined && !isTableRoute ? (
        <Link
          to="/table"
          className={cn(
            buttonVariants({ variant: "default", size: "sm" }),
            "inline-flex h-8 rounded-full px-2.5 text-xs font-bold whitespace-nowrap shadow-none sm:px-3.5",
          )}
        >
          <AppIcon icon={QrCode01Icon} size={14} data-icon="inline-start" />
          <span className="sm:hidden">#{tableNumber}</span>
          <span className="hidden sm:inline">
            {isAr ? `ترابيزة ${tableNumber}` : `Table ${tableNumber}`}
          </span>
        </Link>
      ) : isMenuRoute ? (
        <Link
          to="/table"
          className={cn(
            buttonVariants({ variant: "default", size: "sm" }),
            "hidden h-8 rounded-full px-3.5 text-xs font-bold whitespace-nowrap shadow-none sm:inline-flex",
          )}
        >
          <AppIcon icon={QrCode01Icon} size={15} data-icon="inline-start" />
          <span>{isAr ? "انضم لترابيزة" : "Join a Table"}</span>
        </Link>
      ) : null}

      <Button
        ref={mobileTriggerRef}
        type="button"
        variant="outline"
        size="icon-sm"
        aria-expanded={mobileMenuOpen}
        aria-label={isAr ? "افتح القائمة" : "Open menu"}
        onClick={onOpenMobileMenu}
        className={cn(
          "size-8 shrink-0 rounded-full border-0 shadow-none transition-colors lg:hidden",
          isHomeHeroNav
            ? "bg-black/35 text-white backdrop-blur-md hover:bg-black/50 hover:text-white"
            : "bg-surface-tint text-foreground hover:bg-secondary",
        )}
      >
        <AppIcon icon={Menu01Icon} size={17} />
      </Button>
    </div>
  );
}
