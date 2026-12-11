/** Tests for Use Kds Shortcuts. */
import { afterEach, describe, expect, it } from "vitest";
import { isInsideModalDialog } from "./useKdsShortcuts";

afterEach(() => document.body.replaceChildren());

describe("isInsideModalDialog", () => {
  it("suppresses shortcuts while any modal dialog is open", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(isInsideModalDialog(document.body)).toBe(true);
  });

  it("suppresses shortcuts when focus is inside a dialog", () => {
    document.body.innerHTML = '<dialog><button id="inside">OK</button></dialog>';
    expect(isInsideModalDialog(document.querySelector("#inside"))).toBe(true);
  });

  it("allows shortcuts when no dialog is open and focus is outside one", () => {
    document.body.innerHTML = '<button id="outside">Outside</button>';
    expect(isInsideModalDialog(document.querySelector("#outside"))).toBe(false);
  });
});
