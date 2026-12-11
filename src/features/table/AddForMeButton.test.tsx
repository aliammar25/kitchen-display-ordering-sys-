/** Tests for Add For Me Button. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddForMeButton } from "./AddForMeButton";

afterEach(() => {
  vi.useRealTimers();
});

describe("AddForMeButton", () => {
  it("does not add on the first tap", () => {
    const onConfirm = vi.fn();
    render(<AddForMeButton isAr={false} dishName="Truffle Swiss" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toHaveTextContent("Tap again to add");
  });

  it("adds once on the second tap and goes back to idle", () => {
    const onConfirm = vi.fn();
    render(<AddForMeButton isAr={false} dishName="Truffle Swiss" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByRole("button"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button")).toHaveTextContent("Add 1 for me");
  });

  it("forgets the first tap after a few seconds", () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();
    render(<AddForMeButton isAr dishName="تروفل" onConfirm={onConfirm} compact />);
    fireEvent.click(screen.getByRole("button"));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    fireEvent.click(screen.getByRole("button"));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toHaveTextContent("اضغط تاني للإضافة");
  });
});
