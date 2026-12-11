/** Intersection and scroll-geometry hook synchronizing the active menu category dock. */
import { useCallback, useEffect, useRef } from "react";

interface MenuScrollSpyParams {
  readonly activeCategory: string;
  readonly setActiveCategory: React.Dispatch<React.SetStateAction<string>>;
  readonly sectionIds: ReadonlyArray<string>;
  readonly isHydratingMenu: boolean;
  readonly shouldReduceMotion: boolean;
  readonly stickyBarRef: React.RefObject<HTMLDivElement | null>;
  readonly categoryRailRef: React.RefObject<HTMLDivElement | null>;
  readonly categoryPillRefs: React.RefObject<
    Record<string, HTMLButtonElement | null>
  >;
  readonly sectionRefs: React.RefObject<Record<string, HTMLElement | null>>;
}

const HEADROOM_HIDE_MIN_Y = 120;
const HEADROOM_HIDE_DELTA_PX = 48;
const NAV_VISIBLE_CLEARANCE_PX = 78;
const NAV_HIDDEN_CLEARANCE_PX = 18;
const PROGRAMMATIC_SCROLL_FALLBACK_MS = 1600;

export function getMenuSectionScrollTop(
  targetDocY: number,
  scrollY: number,
  dockHeight: number,
  isNavCurrentlyHidden = false,
): number {
  const deltaY = targetDocY - scrollY;
  const isScrollingUp = deltaY < 40;
  const navWillHide =
    !isScrollingUp &&
    (isNavCurrentlyHidden ||
      (targetDocY - dockHeight - NAV_HIDDEN_CLEARANCE_PX > HEADROOM_HIDE_MIN_Y &&
        deltaY >= HEADROOM_HIDE_DELTA_PX));
  const navClearance = navWillHide
    ? NAV_HIDDEN_CLEARANCE_PX
    : NAV_VISIBLE_CLEARANCE_PX;
  return Math.max(0, Math.round(targetDocY - dockHeight - navClearance));
}

export function useMenuScrollSpy({
  activeCategory,
  setActiveCategory,
  sectionIds,
  isHydratingMenu,
  shouldReduceMotion,
  stickyBarRef,
  categoryRailRef,
  categoryPillRefs,
  sectionRefs,
}: MenuScrollSpyParams) {
  const programmaticScrollUntilRef = useRef(0);
  const railBehaviorRef = useRef<ScrollBehavior>("smooth");

  useEffect(() => {
    const rail = categoryRailRef.current;
    const activeBtn = categoryPillRefs.current[activeCategory];
    if (!rail || !activeBtn) {
      return;
    }
    const railRect = rail.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const deltaCenter =
      btnRect.left + btnRect.width / 2 - (railRect.left + railRect.width / 2);
    if (Math.abs(deltaCenter) < 12) {
      return;
    }
    const useInstant =
      shouldReduceMotion ||
      railBehaviorRef.current === "auto" ||
      Date.now() < programmaticScrollUntilRef.current;
    railBehaviorRef.current = "smooth";
    rail.scrollBy({
      left: deltaCenter,
      behavior: useInstant ? "auto" : "smooth",
    });
  }, [activeCategory, categoryPillRefs, categoryRailRef, shouldReduceMotion]);

  const scrollToCategorySection = useCallback(
    (categoryId: string, instant = false) => {
      const behavior: ScrollBehavior =
        instant || shouldReduceMotion ? "auto" : "smooth";
      programmaticScrollUntilRef.current =
        Date.now() + (instant || shouldReduceMotion ? 120 : PROGRAMMATIC_SCROLL_FALLBACK_MS);
      railBehaviorRef.current = "auto";

      if (categoryId === "all") {
        window.scrollTo({ top: 0, behavior });
        return;
      }

      const targetEl =
        sectionRefs.current[categoryId] ??
        document.getElementById(`menu-section-${categoryId}`);
      if (!targetEl) {
        return;
      }

      const dockHeight =
        stickyBarRef.current?.getBoundingClientRect().height ?? 72;
      const targetDocY = targetEl.getBoundingClientRect().top + window.scrollY;
      const isNavHidden =
        document.documentElement.dataset.navHidden === "true";
      const targetScrollY = getMenuSectionScrollTop(
        targetDocY,
        window.scrollY,
        dockHeight,
        isNavHidden,
      );
      window.scrollTo({ top: targetScrollY, behavior });
    },
    [sectionRefs, shouldReduceMotion, stickyBarRef],
  );

  useEffect(() => {
    if (isHydratingMenu || sectionIds.length === 0) {
      return;
    }
    let rafId = 0;
    const syncActiveSection = () => {
      rafId = 0;
      if (Date.now() < programmaticScrollUntilRef.current) {
        return;
      }
      if (window.scrollY < 100) {
        setActiveCategory((prev) => (prev === "all" ? prev : "all"));
        return;
      }
      const dockBottom =
        stickyBarRef.current?.getBoundingClientRect().bottom ?? 150;
      const readingLine = dockBottom + 44;
      let currentId = sectionIds[0] ?? "all";
      for (const id of sectionIds) {
        const el =
          sectionRefs.current[id] ??
          document.getElementById(`menu-section-${id}`);
        if (el && el.getBoundingClientRect().top <= readingLine) {
          currentId = id;
        }
      }
      setActiveCategory((prev) => (prev === currentId ? prev : currentId));
    };

    const handleScroll = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(syncActiveSection);
      }
    };

    const releaseProgrammaticLock = () => {
      programmaticScrollUntilRef.current = 0;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("scrollend", releaseProgrammaticLock, { passive: true });
    window.addEventListener("wheel", releaseProgrammaticLock, { passive: true });
    window.addEventListener("touchstart", releaseProgrammaticLock, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("scrollend", releaseProgrammaticLock);
      window.removeEventListener("wheel", releaseProgrammaticLock);
      window.removeEventListener("touchstart", releaseProgrammaticLock);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isHydratingMenu, sectionIds, sectionRefs, setActiveCategory, stickyBarRef]);

  return { scrollToCategorySection };
}
