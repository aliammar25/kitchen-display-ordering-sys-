/** Tests for Split People Picker. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TableDiner } from "@/domain/contracts";
import { SplitPeoplePicker } from "./SplitPeoplePicker";
import { defaultSplitDinerIds, toggleSplitDinerId } from "./splitPeople";

const diners: ReadonlyArray<TableDiner> = [
  { id: "d-ali", name: "Ali", avatarId: 1, isYou: true, seatInUse: true },
  { id: "d-mona", name: "Mona", avatarId: 2, isYou: false, seatInUse: true },
  { id: "d-ghost", name: "Old Mona", avatarId: 3, isYou: false },
  { id: "d-kid", name: "Omar Junior", avatarId: 4, isYou: false, seatInUse: true },
];

describe("split people defaults", () => {
  it("ticks seats in use and the payer, leaving the ghost unticked", () => {
    expect(defaultSplitDinerIds(diners, "d-ali")).toEqual(["d-ali", "d-mona", "d-kid"]);
  });

  it("keeps the payer ticked even when their seat flag is missing", () => {
    const withoutFlag: ReadonlyArray<TableDiner> = [
      { id: "d-ali", name: "Ali", avatarId: 1, isYou: true },
    ];
    expect(defaultSplitDinerIds(withoutFlag, "d-ali")).toEqual(["d-ali"]);
    expect(toggleSplitDinerId(["d-ali"], "d-ali", "d-ali")).toEqual(["d-ali"]);
  });
});

describe("SplitPeoplePicker", () => {
  it("shows each-pays for the ticked people and locks the payer", () => {
    const onChange = vi.fn();
    render(
      <SplitPeoplePicker
        diners={diners}
        payerDinerId="d-ali"
        selectedIds={["d-ali", "d-mona", "d-kid"]}
        onChange={onChange}
        locale="en"
        totalPiasters={90_000}
      />,
    );
    expect(screen.getByText("Who's in the split?")).toBeTruthy();
    expect(screen.getByText("Each pays 300 EGP")).toBeTruthy();
    const payer = screen.getByRole("checkbox", { name: "Ali (you)" });
    expect(payer.getAttribute("aria-checked")).toBe("true");
    expect((payer as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(payer);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("names the payer in Arabic too", () => {
    render(
      <SplitPeoplePicker
        diners={diners}
        payerDinerId="d-ali"
        selectedIds={["d-ali", "d-mona"]}
        onChange={vi.fn()}
        locale="ar"
        totalPiasters={90_000}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Ali (أنت)" })).toBeTruthy();
  });

  it("counts the payer in each-pays even when missing from selectedIds", () => {
    render(
      <SplitPeoplePicker
        diners={diners}
        payerDinerId="d-ali"
        selectedIds={["d-mona"]}
        onChange={vi.fn()}
        locale="en"
        totalPiasters={90_000}
      />,
    );
    expect(screen.getByText("Each pays 450 EGP")).toBeTruthy();
    expect(screen.queryByText("Pick at least 2 people")).toBeNull();
  });

  it("lets a ghost be ticked and warns below 2 people", () => {
    const onChange = vi.fn();
    render(
      <SplitPeoplePicker
        diners={diners}
        payerDinerId="d-ali"
        selectedIds={["d-ali"]}
        onChange={onChange}
        locale="en"
        totalPiasters={90_000}
      />,
    );
    expect(screen.getByText("Pick at least 2 people")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Old Mona/ }));
    expect(onChange).toHaveBeenCalledWith(["d-ali", "d-ghost"]);
  });
});
