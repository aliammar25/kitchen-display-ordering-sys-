/** Tests for Live clock. */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useClockMinute, useLastDefined } from "./live-clock";

describe("useLastDefined", () => {
  it("keeps the last result while the same viewer's query reloads", () => {
    const { result, rerender } = renderHook(
      ({ value, key }: { value: string | undefined; key: string }) => useLastDefined(value, key),
      { initialProps: { value: "tables@20:00" as string | undefined, key: "guest" } },
    );
    rerender({ value: undefined, key: "guest" });
    expect(result.current).toBe("tables@20:00");
    rerender({ value: "tables@20:01", key: "guest" });
    expect(result.current).toBe("tables@20:01");
  });

  it("never shows one viewer's data to another while loading", () => {
    const { result, rerender } = renderHook(
      ({ value, key }: { value: string | undefined; key: string }) => useLastDefined(value, key),
      { initialProps: { value: "staff view" as string | undefined, key: "staff-token" } },
    );
    rerender({ value: undefined, key: "" });
    expect(result.current).toBeUndefined();
  });

  it("passes null through as a real answer", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | null | undefined }) => useLastDefined(value, "k"),
      { initialProps: { value: "session" as string | null | undefined } },
    );
    rerender({ value: null });
    expect(result.current).toBeNull();
  });
});

describe("useClockMinute", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T18:00:30Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves to the next minute so time-based queries re-run", () => {
    const { result } = renderHook(() => useClockMinute());
    const first = result.current;
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe(first + 1);
  });
});
