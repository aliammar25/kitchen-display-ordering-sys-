/** Tests for Code step storage. */
import { afterEach, describe, expect, it } from "vitest";
import {
  CODE_STEP_FORGET_MS,
  CODE_STEP_TTL_MS,
  clearCodeStep,
  isCodeStepFresh,
  loadCodeStep,
  saveCodeStep,
  type SavedCodeStep,
} from "./code-step-storage";

const entry: SavedCodeStep = {
  email: "guest@example.com",
  sentAtMs: 1_000_000,
  portal: "customer",
};

afterEach(() => {
  clearCodeStep();
});

describe("code step storage", () => {
  it("round-trips the saved entry without any code material", () => {
    saveCodeStep(entry);
    expect(loadCodeStep(entry.sentAtMs + 60_000, "customer")).toEqual({ entry, fresh: true });
    const raw = window.sessionStorage.getItem("krave-signin-code-step-v1") ?? "";
    expect(raw).not.toContain("code");
  });

  it("classifies entries inside the 10-minute TTL as fresh", () => {
    expect(isCodeStepFresh(entry, entry.sentAtMs + CODE_STEP_TTL_MS - 1)).toBe(true);
  });

  it("classifies entries at or past the TTL as stale", () => {
    expect(isCodeStepFresh(entry, entry.sentAtMs + CODE_STEP_TTL_MS)).toBe(false);
    expect(isCodeStepFresh(entry, entry.sentAtMs + CODE_STEP_TTL_MS + 60_000)).toBe(false);
  });

  it("returns null when nothing is saved or the entry is malformed", () => {
    expect(loadCodeStep(Date.now(), "customer")).toBeNull();
    window.sessionStorage.setItem("krave-signin-code-step-v1", JSON.stringify({ nope: 1 }));
    expect(loadCodeStep(Date.now(), "customer")).toBeNull();
  });

  it("clears the saved entry", () => {
    saveCodeStep(entry);
    clearCodeStep();
    expect(loadCodeStep(entry.sentAtMs, "customer")).toBeNull();
  });

  it("ignores a step saved by the other portal", () => {
    saveCodeStep(entry);
    expect(loadCodeStep(entry.sentAtMs + 60_000, "staff")).toBeNull();
  });

  it("keeps an expired step for a while, then forgets it", () => {
    saveCodeStep(entry);
    expect(loadCodeStep(entry.sentAtMs + CODE_STEP_TTL_MS, "customer")).toEqual({ entry, fresh: false });
    expect(loadCodeStep(entry.sentAtMs + CODE_STEP_FORGET_MS, "customer")).toBeNull();
  });
});
