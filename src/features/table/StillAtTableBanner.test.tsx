/** Tests for Still At Table Banner. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StillAtTableBanner } from "./StillAtTableBanner";

const MINUTE_MS = 60 * 1000;
const openedAtMs = Date.parse("2026-12-13T19:00:00+02:00");
const noOrderReleaseAtMs = openedAtMs + 30 * MINUTE_MS;
const afterMealReleaseAtMs = Date.parse("2026-12-13T21:40:00+02:00");

function setNow(offsetMs: number) {
  vi.setSystemTime(openedAtMs + offsetMs);
}

async function okTrue(): Promise<boolean> {
  return true;
}
async function extendOk(): Promise<{ ok: true; releaseAtMs: number }> {
  return { ok: true, releaseAtMs: afterMealReleaseAtMs };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(openedAtMs);
});

afterEach(() => {
  window.sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("StillAtTableBanner leaving request", () => {
  it("asks a tablemate to confirm they are still here and wires both buttons", async () => {
    const handlers = { still: okTrue, left: okTrue };
    const onStillHere = vi.spyOn(handlers, "still");
    const onLeft = vi.spyOn(handlers, "left");
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        isAr={false}
        leavingRequest={{
          byName: "Mona",
          releaseAtMs: openedAtMs + 5 * MINUTE_MS,
        }}
        onStillHere={handlers.still}
        onLeft={handlers.left}
      />,
    );
    expect(screen.getByText(/Still at the table\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /We're still here/ }));
    expect(onStillHere).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: /I've left too/ }));
    expect(onLeft).toHaveBeenCalledTimes(1);
  });

  it("does not ask the guest who sent the leaving request", () => {
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        isAr={false}
        leavingRequest={{
          byName: "You",
          byYou: true,
          releaseAtMs: openedAtMs + 5 * MINUTE_MS,
        }}
        onStillHere={okTrue}
        onLeft={okTrue}
      />,
    );
    expect(screen.queryByText(/Still at the table\?/)).toBeNull();
  });
});

function renderNoOrder(nowOffsetMs: number) {
  setNow(nowOffsetMs);
  return render(
    <StillAtTableBanner
      tableNumber="7"
      releaseAtMs={noOrderReleaseAtMs}
      releaseMode="no_order"
      isAr={false}
      onStillHere={okTrue}
      onLeft={okTrue}
    />,
  );
}

describe("StillAtTableBanner visit reminders", () => {

  it("shows the first no-order reminder at +20 with the freed time, OK dismisses it", () => {
    renderNoOrder(20 * MINUTE_MS);
    expect(screen.getByText(/Please send and pay for your order to keep this table/)).toBeTruthy();
    expect(screen.getByText(/7:30 PM/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText(/Please send your order/)).toBeNull();
  });

  it("shows the last no-order reminder at +25", () => {
    renderNoOrder(25 * MINUTE_MS);
    expect(screen.getByText(/Last reminder/)).toBeTruthy();
  });

  it("says the table is being freed now once the release time has passed", () => {
    renderNoOrder(31 * MINUTE_MS);
    expect(screen.getByText(/being freed now/)).toBeTruthy();
  });

  it("stays quiet at +19", () => {
    renderNoOrder(19 * MINUTE_MS);
    expect(screen.queryByText(/keep this table/)).toBeNull();
  });

  it("shows the after-meal reminder with +15 min when the extension is available", () => {
    const extendHandlers = { extend: async (): Promise<{ ok: true; releaseAtMs: number }> => ({ ok: true, releaseAtMs: afterMealReleaseAtMs + 15 * MINUTE_MS }) };
    const onExtend = vi.spyOn(extendHandlers, "extend");
    vi.setSystemTime(afterMealReleaseAtMs - 9 * MINUTE_MS);
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        extensionAvailable
        isAr={false}
        onStillHere={okTrue}
        onLeft={okTrue}
        onExtend={extendHandlers.extend}
      />,
    );
    expect(screen.getByText(/We hope you enjoyed your meal/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /\+15 min/ }));
    expect(onExtend).toHaveBeenCalledTimes(1);
  });

  it("hides +15 min when the extension is not available", () => {
    vi.setSystemTime(afterMealReleaseAtMs - 9 * MINUTE_MS);
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        extensionAvailable={false}
        isAr={false}
        onStillHere={okTrue}
        onLeft={okTrue}
        onExtend={extendOk}
      />,
    );
    expect(screen.queryByRole("button", { name: /\+15 min/ })).toBeNull();
  });
});

describe("StillAtTableBanner booking and clearing notes", () => {
  const bookingStartMs = Date.parse("2026-12-13T21:30:00+02:00");
  const finishByMs = Date.parse("2026-12-13T21:10:00+02:00");

  it("shows the quiet booked-from line before the finish-by", () => {
    vi.setSystemTime(openedAtMs + 10 * MINUTE_MS);
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        bookingStartMs={bookingStartMs}
        finishByMs={finishByMs}
        isAr={false}
        onStillHere={okTrue}
        onLeft={okTrue}
      />,
    );
    expect(screen.getByText(/Booked from/)).toBeTruthy();
    expect(screen.getByText(/please finish by/)).toBeTruthy();
  });

  it("escalates to the finish-now alert from the finish-by", () => {
    vi.setSystemTime(finishByMs);
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        bookingStartMs={bookingStartMs}
        finishByMs={finishByMs}
        isAr={false}
        onStillHere={okTrue}
        onLeft={okTrue}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Please finish now");
  });

  it("shows the soft clearing note while clearing is in the future", () => {
    render(
      <StillAtTableBanner
        tableNumber="7"
        releaseAtMs={afterMealReleaseAtMs}
        releaseMode="after_meal"
        clearingUntilMs={openedAtMs + 4 * MINUTE_MS}
        isAr={false}
        onStillHere={okTrue}
        onLeft={okTrue}
      />,
    );
    expect(screen.getByText(/please allow a few minutes/)).toBeTruthy();
  });
});
