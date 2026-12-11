/** Tests for Use menu scroll spy. */
import { describe, expect, it } from "vitest";
import { getMenuSectionScrollTop } from "./use-menu-scroll-spy";

describe("getMenuSectionScrollTop", () => {
  it("clears both navbar and sticky dock when jumping up to an earlier section", () => {
    expect(getMenuSectionScrollTop(600, 1800, 96, false)).toBe(426);
    expect(getMenuSectionScrollTop(600, 1800, 96, true)).toBe(426);
  });

  it("uses compact hidden-nav clearance when jumping far down so headroom hides cleanly", () => {
    expect(getMenuSectionScrollTop(1200, 200, 96, false)).toBe(1086);
  });

  it("keeps full nav clearance when navbar is visible and downward jump is too small to hide it", () => {
    expect(getMenuSectionScrollTop(230, 190, 96, false)).toBe(56);
  });

  it("clamps at zero near the top of the menu", () => {
    expect(getMenuSectionScrollTop(100, 0, 96, false)).toBe(0);
  });
});
