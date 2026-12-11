/** Tests for Use mobile headroom. */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMobileHeadroom } from "./use-mobile-headroom";

describe("useMobileHeadroom", () => {
  let scrollYValue = 0;
  let scrollHeightValue = 2400;

  beforeEach(() => {
    vi.useFakeTimers();
    scrollYValue = 0;
    scrollHeightValue = 2400;
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => scrollYValue,
    });
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      get: () => scrollHeightValue,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete document.documentElement.dataset.navHidden;
  });

  const scrollTo = (y: number, gapBeforeMs = 350) => {
    act(() => {
      vi.advanceTimersByTime(gapBeforeMs);
      scrollYValue = y;
      window.dispatchEvent(new Event("scroll"));
      vi.advanceTimersByTime(16);
    });
  };

  it("hides on decisive downward scroll and reveals on upward scroll", () => {
    const { result } = renderHook(
      ({ pathname, lockVisible }) =>
        useMobileHeadroom({ pathname, lockVisible }),
      { initialProps: { pathname: "/menu", lockVisible: false } },
    );

    expect(result.current.effectiveNavHidden).toBe(false);
    expect(result.current.isScrolled).toBe(false);

    scrollTo(150);
    scrollTo(210);
    expect(result.current.isScrolled).toBe(true);
    expect(result.current.effectiveNavHidden).toBe(true);
    expect(document.documentElement.dataset.navHidden).toBe("true");

    scrollTo(175);
    expect(result.current.effectiveNavHidden).toBe(false);
    expect(document.documentElement.dataset.navHidden).toBe("false");
  });

  it("stays visible after lockVisible activates and then releases", () => {
    const { result, rerender } = renderHook(
      ({ pathname, lockVisible }) =>
        useMobileHeadroom({ pathname, lockVisible }),
      { initialProps: { pathname: "/menu", lockVisible: false } },
    );

    scrollTo(150);
    scrollTo(210);
    expect(result.current.effectiveNavHidden).toBe(true);

    rerender({ pathname: "/menu", lockVisible: true });
    expect(result.current.effectiveNavHidden).toBe(false);

    rerender({ pathname: "/menu", lockVisible: false });
    expect(result.current.effectiveNavHidden).toBe(false);
  });

  it("never renders hidden for even one frame when switching routes and returning", () => {
    const observedRenders: Array<{ pathname: string; hidden: boolean }> = [];
    const { result, rerender } = renderHook(
      ({ pathname, lockVisible }) => {
        const state = useMobileHeadroom({ pathname, lockVisible });
        observedRenders.push({ pathname, hidden: state.effectiveNavHidden });
        return state;
      },
      { initialProps: { pathname: "/menu", lockVisible: false } },
    );

    scrollTo(150);
    scrollTo(210);
    expect(result.current.effectiveNavHidden).toBe(true);

    observedRenders.length = 0;
    scrollYValue = 0;
    rerender({ pathname: "/about", lockVisible: false });
    expect(observedRenders.every((entry) => !entry.hidden)).toBe(true);

    observedRenders.length = 0;
    rerender({ pathname: "/menu", lockVisible: false });
    expect(observedRenders.every((entry) => !entry.hidden)).toBe(true);
  });

  it("reveals near bottom of scrollable page and clamps rubber-band overscroll", () => {
    const { result } = renderHook(
      ({ pathname, lockVisible }) =>
        useMobileHeadroom({ pathname, lockVisible }),
      { initialProps: { pathname: "/menu", lockVisible: false } },
    );

    scrollTo(150);
    scrollTo(210);
    expect(result.current.effectiveNavHidden).toBe(true);

    const maxScroll = scrollHeightValue - window.innerHeight;
    scrollTo(maxScroll + 40);
    expect(result.current.effectiveNavHidden).toBe(false);

    scrollTo(-30);
    expect(result.current.effectiveNavHidden).toBe(false);
    expect(result.current.isScrolled).toBe(false);
  });

  it("never hides on short non-scrollable pages", () => {
    scrollHeightValue = window.innerHeight + 80;
    const { result } = renderHook(
      ({ pathname, lockVisible }) =>
        useMobileHeadroom({ pathname, lockVisible }),
      { initialProps: { pathname: "/about", lockVisible: false } },
    );

    scrollTo(70);
    expect(result.current.effectiveNavHidden).toBe(false);
  });

  it("ignores rapid direction jitter within the cooldown window", () => {
    const { result } = renderHook(
      ({ pathname, lockVisible }) =>
        useMobileHeadroom({ pathname, lockVisible }),
      { initialProps: { pathname: "/menu", lockVisible: false } },
    );

    scrollTo(180);
    expect(result.current.effectiveNavHidden).toBe(true);

    scrollTo(140, 50);
    expect(result.current.effectiveNavHidden).toBe(true);

    scrollTo(100, 300);
    expect(result.current.effectiveNavHidden).toBe(false);
  });
});
