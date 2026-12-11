import { describe, expect, it } from "vitest";
import { isKeptOrphanLineUnavailable } from "./cartRemoval";

describe("isKeptOrphanLineUnavailable", () => {
  it("keeps an available dish protected on a seeded menu", () => {
    expect(
      isKeptOrphanLineUnavailable({
        dish: { soldOut: false, isArchived: false },
        hasSeededMenu: true,
      }),
    ).toBe(false);
  });

  it("marks a sold-out or archived dish unavailable so checkout cannot deadlock", () => {
    expect(
      isKeptOrphanLineUnavailable({
        dish: { soldOut: true, isArchived: false },
        hasSeededMenu: true,
      }),
    ).toBe(true);
    expect(
      isKeptOrphanLineUnavailable({
        dish: { soldOut: false, isArchived: true },
        hasSeededMenu: true,
      }),
    ).toBe(true);
  });

  it("treats a deleted dish as unavailable only when the menu table is seeded", () => {
    expect(
      isKeptOrphanLineUnavailable({
        dish: null,
        hasSeededMenu: true,
      }),
    ).toBe(true);
    expect(
      isKeptOrphanLineUnavailable({
        dish: null,
        hasSeededMenu: false,
      }),
    ).toBe(false);
  });
});
