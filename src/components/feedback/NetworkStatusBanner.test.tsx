/** Tests for Network Status Banner. */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleDirectionProvider } from "@/app/locale-context";
import { NetworkStatusBanner } from "./NetworkStatusBanner";

function renderBanner() {
  return render(
    <LocaleDirectionProvider>
      <NetworkStatusBanner />
    </LocaleDirectionProvider>,
  );
}

describe("NetworkStatusBanner", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders nothing while initially online", () => {
    renderBanner();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the offline banner when connectivity drops", () => {
    renderBanner();

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });

    expect(screen.getByRole("status")).toHaveTextContent(
      "You're offline · Reconnecting…",
    );
  });

  it("shows the recovery banner briefly when returning online and then clears", () => {
    vi.useFakeTimers();
    renderBanner();

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "You're offline · Reconnecting…",
    );

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Back online");

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders localized Arabic copy in ar locale", () => {
    vi.useFakeTimers();
    window.localStorage.setItem("krave-locale", "ar");
    renderBanner();

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "لا يوجد اتصال بالإنترنت · جاري إعادة الاتصال...",
    );

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("تم استعادة الاتصال");
  });

  it("recovers immediately when tab regains visibility while navigator reports online", () => {
    vi.useFakeTimers();
    renderBanner();

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "You're offline · Reconnecting…",
    );

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Back online");
  });
});
