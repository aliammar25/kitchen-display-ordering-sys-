/** Main guest navigation header, mobile menu drawer, and page layout wrapper. */
import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useAppAppearance, type AppLocale } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { KraveWordmark } from "@/components/brand/KraveWordmark";
import { MobileMenuOverlay } from "@/components/layout/MobileMenuOverlay";
import { NavbarUtilityCluster } from "@/components/layout/NavbarUtilityCluster";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { TableCartSheet } from "@/features/menu/TableCartSheet";
import { partitionCartByAvailability } from "@/features/menu/cart-availability";
import {
  NAV_ITEMS,
  type NavItem,
} from "@/components/layout/app-shell-nav";
import { useMobileHeadroom } from "@/components/layout/use-mobile-headroom";
import { useMobileMenuFocusTrap } from "@/components/layout/use-mobile-menu-focus-trap";
import { StaleTableReminderBanner } from "@/features/table/StaleTableReminderBanner";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { readonly children: ReactNode }) {
  const { locale, setLocale } = useAppAppearance();
  const { cart, cartItemCount, menuDishes, soldOutIds, session, account } =
    useKraveStore();
  const isAr = locale === "ar";
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bagSheetOpen, setBagSheetOpen] = useState(false);
  const [staffMenuOpen, setStaffMenuOpen] = useState(false);
  const [navFocused, setNavFocused] = useState(false);
  const [navHovered, setNavHovered] = useState(false);
  const { isScrolled, effectiveNavHidden } = useMobileHeadroom({
    pathname,
    lockVisible:
      mobileMenuOpen ||
      staffMenuOpen ||
      navFocused ||
      navHovered,
  });
  const {
    dialogRef: mobileDialogRef,
    closeBtnRef: mobileCloseBtnRef,
    triggerRef: mobileTriggerRef,
  } = useMobileMenuFocusTrap({
    open: mobileMenuOpen,
    onClose: () => {
      setMobileMenuOpen(false);
    },
  });

  const isRouteActive = (to: NavItem["to"]) => {
    if (to === "/") {
      return pathname === "/";
    }
    return pathname === to || pathname.startsWith(`${to}/`);
  };

  const isStaffPath =
    pathname === "/staff" ||
    pathname.startsWith("/staff/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/cashier" ||
    pathname.startsWith("/cashier/") ||
    pathname === "/kds" ||
    pathname.startsWith("/kds/");
  const accountReturnRedirect =
    !account &&
    pathname !== "/account" &&
    !pathname.startsWith("/account/") &&
    !isStaffPath
      ? pathname
      : undefined;
  const formattedCartBadge = cartItemCount > 99 ? "99+" : String(cartItemCount);
  const isHomeHeroNav = pathname === "/" && !isScrolled;
  const isMenuRoute = pathname === "/menu" || pathname.startsWith("/menu/");
  const isTableRoute = pathname === "/table" || pathname.startsWith("/table/");
  const hasFloatingBagCapsule = pathname === "/" || isMenuRoute;
  const showDesktopNavbarBag =
    !hasFloatingBagCapsule && !isTableRoute && cartItemCount > 0;
  const hasUnavailableInBag = partitionCartByAvailability(
    cart,
    menuDishes,
    soldOutIds,
  ).hasUnavailable;

  return (
      <div className="flex min-h-svh flex-col bg-background pb-[env(safe-area-inset-bottom,0px)] text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-background focus:shadow-lg"
      >
        {isAr ? "تخطي إلى المحتوى" : "Skip to content"}
      </a>

      <header
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse" && !effectiveNavHidden) {
            setNavHovered(true);
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") {
            setNavHovered(false);
          }
        }}
        onFocusCapture={() => setNavFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setNavFocused(false);
          }
        }}
        className={cn(
          "sticky top-0 z-40 h-[calc(4.25rem+env(safe-area-inset-top,0px))] px-3 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-6",
          effectiveNavHidden
            ? "pointer-events-none translate-y-[calc(-100%-0.75rem)] opacity-0"
            : "translate-y-0 opacity-100",
        )}
      >
        <div className="relative mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-2.5 sm:px-3">
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 -z-10 rounded-full border border-border/80 bg-glass-bar shadow-glass backdrop-blur-xl",
              isScrolled ? "opacity-100" : "opacity-0",
            )}
          />

          <Link
            to="/"
            aria-label={isAr ? "كريف، الصفحة الرئيسية" : "Krave, home"}
            className="flex shrink-0 items-center rounded-full py-0.5 pe-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:ps-3"
          >
            <span className="inline-flex items-center">
              <KraveWordmark
                locale={locale}
                tone={isHomeHeroNav ? "white" : "brand"}
                className={cn(
                  "h-7",
                  isHomeHeroNav && "drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)]",
                )}
              />
            </span>
          </Link>

          <nav
            aria-label={isAr ? "التنقل الرئيسي" : "Primary"}
            className="hidden items-center gap-0.5 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative z-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors duration-200 ease-[var(--ease-out)] outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    isHomeHeroNav
                      ? active
                        ? "text-white"
                        : "text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                      : active
                        ? "text-foreground"
                        : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/70 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {active ? (
                    <span
                      className={cn(
                        "absolute inset-0 -z-10 rounded-full ring-1 transition-[background-color,box-shadow] duration-200 ease-[var(--ease-out)]",
                        isHomeHeroNav
                          ? "bg-white/18 ring-white/25 backdrop-blur-md"
                          : "bg-secondary ring-border",
                      )}
                    />
                  ) : null}
                  {isAr ? item.labelAr : item.labelEn}
                </Link>
              );
            })}
          </nav>

          <NavbarUtilityCluster
            isAr={isAr}
            isHomeHeroNav={isHomeHeroNav}
            locale={locale}
            onLocaleChange={(next) => setLocale(next as AppLocale)}
            cartItemCount={cartItemCount}
            formattedCartBadge={formattedCartBadge}
            hasUnavailableInBag={hasUnavailableInBag}
            showDesktopNavbarBag={showDesktopNavbarBag}
            onOpenBag={() => setBagSheetOpen(true)}
            accountReturnRedirect={accountReturnRedirect}
            onStaffMenuOpenChange={setStaffMenuOpen}
            isJoined={session.isJoined}
            tableNumber={session.tableNumber}
            isMenuRoute={isMenuRoute}
            isTableRoute={isTableRoute}
            mobileMenuOpen={mobileMenuOpen}
            mobileTriggerRef={mobileTriggerRef}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        </div>
      </header>

      <MobileMenuOverlay
        open={mobileMenuOpen}
        locale={locale}
        isAr={isAr}
        account={account}
        tableNumber={session.tableNumber}
        isJoined={session.isJoined}
        cartItemCount={cartItemCount}
        hasUnavailableInBag={hasUnavailableInBag}
        formattedCartBadge={formattedCartBadge}
        accountReturnRedirect={accountReturnRedirect}
        isTableRoute={isTableRoute}
        dialogRef={mobileDialogRef}
        closeBtnRef={mobileCloseBtnRef}
        isRouteActive={isRouteActive}
        onClose={() => setMobileMenuOpen(false)}
        onOpenBag={() => setBagSheetOpen(true)}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className={cn("flex-1 outline-none", pathname !== "/" && "pb-14 pt-2 sm:pt-3")}
      >
        {pathname !== "/" ? <StaleTableReminderBanner /> : null}
        {children}
      </main>

      {pathname === "/" ||
      pathname === "/menu" ||
      pathname.startsWith("/menu/") ||
      pathname === "/about" ||
      pathname.startsWith("/about/") ||
      pathname === "/flamelink" ||
      pathname.startsWith("/flamelink/") ? (
        <SiteFooter />
      ) : null}

      <TableCartSheet open={bagSheetOpen} onOpenChange={setBagSheetOpen} />
    </div>
  );
}
