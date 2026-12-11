/** Tests for Display name. */
import { describe, expect, it } from "vitest";
import {
  formatTableDisplayName,
  getNameInitials,
  formatTablemateCount,
  sanitizeDisplayName,
} from "./display-name";

describe("getNameInitials (break-ui worst cases)", () => {
  it("skips suffixes like Jr, Sr, III when computing initials", () => {
    expect(getNameInitials("John Montgomery III")).toBe("JM");
    expect(getNameInitials("Robert Downey Jr.")).toBe("RD");
  });

  it("handles emoji-prefixed names without returning an emoji or broken surrogate", () => {
    expect(getNameInitials("🎉 Ali")).toBe("AL");
    expect(getNameInitials("🔥")).toBe("K");
  });

  it("handles short, accented, and Arabic names cleanly", () => {
    expect(getNameInitials("Jo")).toBe("JO");
    expect(getNameInitials("Aleksandra Wiśniewska-Kowalczyk")).toBe("AW");
    expect(getNameInitials("أحمد هشام")).toBe("أ ه");
  });
});

describe("formatTableDisplayName & sanitizeDisplayName", () => {
  it("compacts long two-word names to First L. without overflowing", () => {
    expect(formatTableDisplayName("Aleksandra Kowalczyk", 14)).toBe(
      "Aleksandra K.",
    );
    expect(sanitizeDisplayName("  Ahmed   Hesham   Extra  ").length).toBeLessThanOrEqual(
      20,
    );
  });
});

describe("compound and long names", () => {
  it("counts code points like the server, so both keep the same name", () => {
    expect(sanitizeDisplayName("Ahmed " + "a\u0301".repeat(18))).toBe("Ahmed");
    expect(sanitizeDisplayName("👨‍👩‍👧‍👦".repeat(4) + " Ahmed Hesham")).toBe("👨‍👩‍👧‍👦".repeat(3) + "👨‍👩");
  });

  it("keeps compound names whole and never cuts a word", () => {
    expect(sanitizeDisplayName("يوسف عبد الرحمن محمد")).toBe("يوسف عبد الرحمن");
    expect(sanitizeDisplayName("Youssef Abd El Rahman Ali")).toBe("Youssef Abd El Rahman");
    expect(sanitizeDisplayName("Abdelrahman Elshennawy")).toBe("Abdelrahman Elshennawy");
    expect(sanitizeDisplayName("Nour Eldin Hassan Ali")).toBe("Nour Eldin Hassan");
    expect(sanitizeDisplayName("عبد الله محمود")).toBe("عبد الله محمود");
    expect(sanitizeDisplayName("Mohamed Abdelmoneim Elsayed")).toBe("Mohamed Abdelmoneim");
  });

  it("compacts to First L. with compound first names intact", () => {
    expect(formatTableDisplayName("عبد الله محمود", 12)).toBe("عبد الله م.");
    expect(formatTableDisplayName("عبد الله محمود", 10)).toBe("عبد الله");
    expect(formatTableDisplayName("Ahmed Hesham", 12)).toBe("Ahmed Hesham");
    expect(formatTableDisplayName("Ahmed Hesham", 9)).toBe("Ahmed H.");
  });
});

describe("formatTablemateCount", () => {
  it("counts tablemates instead of listing hidden names", () => {
    expect(formatTablemateCount(0, false)).toBe("");
    expect(formatTablemateCount(1, false)).toBe("1 guest");
    expect(formatTablemateCount(3, false)).toBe("3 guests");
    expect(formatTablemateCount(2, true)).toBe("ضيفين");
    expect(formatTablemateCount(4, true)).toBe("4 ضيوف");
  });
});
