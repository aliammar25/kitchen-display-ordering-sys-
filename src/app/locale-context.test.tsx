/** Tests for Locale context. */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  LocaleDirectionProvider,
  useAppAppearance,
} from "./locale-context";

function ThemeProbe() {
  const { theme, toggleTheme } = useAppAppearance();
  return (
    <button type="button" onClick={() => toggleTheme({ x: 10, y: 10 })}>
      {theme}
    </button>
  );
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.remove();
  });
});


describe("LocaleDirectionProvider theme switching", () => {
  it("applies and saves the theme directly when no view transition is available", () => {
    render(
      <LocaleDirectionProvider>
        <ThemeProbe />
      </LocaleDirectionProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "light" }));

    expect(screen.getByRole("button", { name: "dark" })).toBeInTheDocument();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("krave-theme")).toBe("dark");
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    ).toBe("#131313");
  });

  it("keeps the light/dark theme-color meta split when toggling the theme", () => {
    const lightMeta = document.createElement("meta");
    lightMeta.name = "theme-color";
    lightMeta.setAttribute("media", "(prefers-color-scheme: light)");
    lightMeta.content = "#FBFAF8";
    const darkMeta = document.createElement("meta");
    darkMeta.name = "theme-color";
    darkMeta.setAttribute("media", "(prefers-color-scheme: dark)");
    darkMeta.content = "#131313";
    document.head.append(lightMeta, darkMeta);

    render(
      <LocaleDirectionProvider>
        <ThemeProbe />
      </LocaleDirectionProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "light" }));

    expect(lightMeta.getAttribute("content")).toBe("#FBFAF8");
    expect(darkMeta.getAttribute("content")).toBe("#131313");
  });
});
