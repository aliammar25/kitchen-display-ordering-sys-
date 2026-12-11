/** Root layout route, wraps every page in the app. */
import {
  createRootRoute,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { useAppAppearance } from "@/app/locale-context";
import { NetworkStatusBanner } from "@/components/feedback/NetworkStatusBanner";
import { RouteErrorFallback } from "@/components/feedback/RouteErrorFallback";
import { RouteNotFound } from "@/components/feedback/RouteNotFound";

const TanStackRouterDevtools =
  import.meta.env.DEV && import.meta.env.VITE_SHOW_ROUTER_DEVTOOLS === "true"
    ? lazy(() =>
        import("@tanstack/react-router-devtools").then((module) => ({
          default: module.TanStackRouterDevtools,
        })),
      )
    : () => null;

function resolvePageTitle(pathname: string, isAr: boolean): string {
  if (pathname === "/menu" || pathname.startsWith("/menu/")) {
    return isAr ? "المنيو · كريف" : "Menu · Krave";
  }
  if (pathname === "/table" || pathname.startsWith("/table/")) {
    return isAr ? "الترابيزة والحساب · كريف" : "Table & Check · Krave";
  }
  if (pathname === "/track" || pathname.startsWith("/track/")) {
    return isAr ? "متابعة الطلب · كريف" : "Order Tracker · Krave";
  }
  if (pathname === "/about" || pathname.startsWith("/about/")) {
    return isAr ? "قصتنا · كريف" : "Our Story · Krave";
  }
  if (pathname === "/privacy" || pathname.startsWith("/privacy/")) {
    return isAr ? "سياسة الخصوصية · كريف" : "Privacy Policy · Krave";
  }
  if (pathname === "/terms" || pathname.startsWith("/terms/")) {
    return isAr ? "الشروط والأحكام · كريف" : "Terms of Service · Krave";
  }
  if (pathname === "/account" || pathname.startsWith("/account/")) {
    return isAr ? "حسابي · كريف" : "Account · Krave";
  }
  if (pathname.startsWith("/reserve/manage/")) {
    return isAr ? "إدارة الحجز · كريف" : "Manage Reservation · Krave";
  }
  if (pathname === "/flamelink" || pathname.startsWith("/flamelink/")) {
    return isAr ? "نظام فليم لينك · كريف" : "FlameLink OS · Krave";
  }
  if (pathname === "/staff" || pathname.startsWith("/staff/")) {
    return isAr ? "بوابة الطاقم · كريف" : "Staff Portal · Krave";
  }
  if (pathname === "/cashier" || pathname.startsWith("/cashier/")) {
    return isAr ? "كاشير الصالة (POS) · كريف" : "Cashier POS · Krave";
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return isAr ? "لوحة الإدارة · كريف" : "Admin Dashboard · Krave";
  }
  if (pathname === "/kds" || pathname.startsWith("/kds/")) {
    return isAr ? "شاشة المطبخ (KDS) · كريف" : "Kitchen Pass (KDS) · Krave";
  }
  if (pathname === "/floor" || pathname.startsWith("/floor/")) {
    return isAr ? "طاقم الصالة · كريف" : "Floor Staff · Krave";
  }
  return isAr
    ? "كريف · سماش برجر، بيتزا ومشويات"
    : "Krave · Smash Burgers, Pizza & Grill";
}

function RootLayout() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const isStaffWorkspace =
    pathname === "/kds" ||
    pathname.startsWith("/kds/") ||
    pathname === "/cashier" ||
    pathname.startsWith("/cashier/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/floor" ||
    pathname.startsWith("/floor/");
  const prevPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    document.title = resolvePageTitle(pathname, isAr);
  }, [pathname, isAr]);

  useEffect(() => {
    const previous = prevPathnameRef.current;
    prevPathnameRef.current = pathname;
    if (previous === null || previous === pathname) {
      return;
    }

    const mainEl =
      document.querySelector<HTMLElement>("#main-content") ??
      document.querySelector<HTMLElement>("main");
    if (mainEl) {
      if (!mainEl.hasAttribute("tabindex")) {
        mainEl.setAttribute("tabindex", "-1");
      }
      mainEl.focus({ preventScroll: true });
    }
  }, [pathname]);

  return (
    <>
      {isStaffWorkspace ? (
        <Outlet />
      ) : (
        <AppShell>
          <Outlet />
        </AppShell>
      )}
      <NetworkStatusBanner />
      <Suspense fallback={null}>
        <TanStackRouterDevtools position="bottom-left" />
      </Suspense>
    </>
  );
}

export const Route = createRootRoute({
  component: RootLayout,
  errorComponent: RouteErrorFallback,
  notFoundComponent: RouteNotFound,
});
