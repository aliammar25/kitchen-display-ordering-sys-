/** Scroll-direction hook hiding/revealing the mobile header smoothly without jitter. */
import { useEffect, useRef, useState } from "react";

const SCROLLED_ON_Y = 18;
const SCROLLED_OFF_Y = 6;
const TOP_PIN_Y = 64;
const HIDE_MIN_Y = 120;
const HIDE_DELTA_PX = 48;
const SHOW_DELTA_PX = 24;
const TOGGLE_COOLDOWN_MS = 280;
const BOTTOM_REVEAL_THRESHOLD_PX = 24;

export function useMobileHeadroom({
  pathname,
  lockVisible,
}: {
  readonly pathname: string;
  readonly lockVisible: boolean;
}) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [hiddenForPath, setHiddenForPath] = useState<string | null>(null);
  const isScrolledRef = useRef(false);
  const hiddenForPathRef = useRef<string | null>(null);
  const lockVisibleRef = useRef(lockVisible);
  const lastScrollYRef = useRef(0);
  const scrollAccumRef = useRef(0);
  const lastToggleMsRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    lockVisibleRef.current = lockVisible;
    if (lockVisible) {
      scrollAccumRef.current = 0;
      if (hiddenForPathRef.current !== null) {
        hiddenForPathRef.current = null;
        setHiddenForPath(null);
      }
    }
  }, [lockVisible]);

  useEffect(() => {
    const syncHiddenPath = (next: string | null) => {
      if (hiddenForPathRef.current !== next) {
        hiddenForPathRef.current = next;
        setHiddenForPath(next);
      }
    };

    const updateScroll = () => {
      scrollRafRef.current = null;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const y = Math.min(maxScroll, Math.max(0, window.scrollY));
      const nextScrolled = isScrolledRef.current
        ? y > SCROLLED_OFF_Y
        : y > SCROLLED_ON_Y;
      if (nextScrolled !== isScrolledRef.current) {
        isScrolledRef.current = nextScrolled;
        setIsScrolled(nextScrolled);
      }

      const delta = y - lastScrollYRef.current;
      lastScrollYRef.current = y;

      const atBottomOfScrollablePage =
        maxScroll > HIDE_MIN_Y && y >= maxScroll - BOTTOM_REVEAL_THRESHOLD_PX;

      if (y < TOP_PIN_Y || atBottomOfScrollablePage || lockVisibleRef.current) {
        syncHiddenPath(null);
        scrollAccumRef.current = 0;
        return;
      }

      if (Math.abs(delta) < 1) {
        return;
      }

      if (
        (delta > 0 && scrollAccumRef.current < 0) ||
        (delta < 0 && scrollAccumRef.current > 0)
      ) {
        scrollAccumRef.current = delta;
      } else {
        scrollAccumRef.current += delta;
      }

      const now = performance.now();
      if (now - lastToggleMsRef.current < TOGGLE_COOLDOWN_MS) {
        return;
      }

      if (
        scrollAccumRef.current >= HIDE_DELTA_PX &&
        y > HIDE_MIN_Y &&
        hiddenForPathRef.current !== pathname
      ) {
        lastToggleMsRef.current = now;
        scrollAccumRef.current = 0;
        syncHiddenPath(pathname);
      } else if (
        scrollAccumRef.current <= -SHOW_DELTA_PX &&
        hiddenForPathRef.current !== null
      ) {
        lastToggleMsRef.current = now;
        scrollAccumRef.current = 0;
        syncHiddenPath(null);
      }
    };

    const onScroll = () => {
      if (scrollRafRef.current === null) {
        scrollRafRef.current = window.requestAnimationFrame(updateScroll);
      }
    };

    lastScrollYRef.current =
      typeof window === "undefined" ? 0 : Math.max(0, window.scrollY);
    scrollAccumRef.current = 0;
    syncHiddenPath(null);

    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, [pathname]);

  const effectiveNavHidden = hiddenForPath === pathname && !lockVisible;

  useEffect(() => {
    document.documentElement.dataset.navHidden = effectiveNavHidden
      ? "true"
      : "false";
    return () => {
      delete document.documentElement.dataset.navHidden;
    };
  }, [effectiveNavHidden]);

  return { isScrolled, effectiveNavHidden };
}
