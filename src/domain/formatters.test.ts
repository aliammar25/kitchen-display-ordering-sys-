/** Tests for Formatters. */
import { describe, expect, it } from "vitest";
import { getOrderStageIndex } from "./formatters";

describe("getOrderStageIndex", () => {
  it("maps active KDS stages cleanly and never reports cancelled as ready", () => {
    expect(getOrderStageIndex("new")).toBe(0);
    expect(getOrderStageIndex("firing")).toBe(1);
    expect(getOrderStageIndex("ready")).toBe(2);
    expect(getOrderStageIndex("served")).toBe(2);
    expect(getOrderStageIndex("cancelled")).toBe(-1);
  });
});
