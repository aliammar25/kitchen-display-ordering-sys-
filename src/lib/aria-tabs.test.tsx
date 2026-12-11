/** Tests for Aria tabs. */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { handleTabListKeyDown } from "./aria-tabs";

function Tabs({ isAr = false }: { readonly isAr?: boolean }) {
  const [selected, setSelected] = useState(0);
  return (
    <div
      role="tablist"
      onKeyDown={(event) =>
        handleTabListKeyDown(event, selected, 3, isAr, setSelected)
      }
    >
      {["One", "Two", "Three"].map((label, index) => (
        <button
          type="button"
          key={label}
          role="tab"
          aria-selected={selected === index}
          tabIndex={selected === index ? 0 : -1}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

describe("handleTabListKeyDown", () => {
  it("moves with wrapping and supports Home and End", () => {
    render(<Tabs />);
    const one = screen.getByRole("tab", { name: "One" });
    one.focus();
    fireEvent.keyDown(one, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Three" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Three" }), {
      key: "Home",
    });
    expect(one).toHaveFocus();
    fireEvent.keyDown(one, { key: "End" });
    expect(screen.getByRole("tab", { name: "Three" })).toHaveFocus();
  });

  it("reverses the horizontal arrow direction in RTL", () => {
    render(<Tabs isAr />);
    const one = screen.getByRole("tab", { name: "One" });
    one.focus();
    fireEvent.keyDown(one, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Three" })).toHaveFocus();
  });
});
