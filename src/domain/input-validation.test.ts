/** Tests for Input validation. */
import { describe, expect, it } from "vitest";
import {
  hasMeaningfulName,
  hasMeaningfulText,
  isValidEmailAddress,
  normalizeDigitsOnly,
  sanitizePersonNameInput,
  sanitizePhoneInput,
  stripControlChars,
} from "./input-validation";

describe("input-validation (security & break-ui)", () => {
  it("strips letters from PIN/OTP inputs and converts Arabic-Indic numerals", () => {
    expect(normalizeDigitsOnly("mmmm", 4)).toBe("");
    expect(normalizeDigitsOnly("12ab3456", 4)).toBe("1234");
    expect(normalizeDigitsOnly("٤٨١٢", 4)).toBe("4812");
    expect(normalizeDigitsOnly("١٢٣٤٥٦٧", 6)).toBe("123456");
  });

  it("strips letters and stray pluses from phone inputs", () => {
    expect(sanitizePhoneInput("+20 10ab2345+6789")).toBe("+20 1023456789");
    expect(sanitizePhoneInput("٠١٠ ٢٣٤٥ ٦٧٨٩")).toBe("010 2345 6789");
  });

  it("rejects numeric/symbol-only names while allowing Arabic & accented names", () => {
    expect(sanitizePersonNameInput("Ahmed123!!", 20)).toBe("Ahmed");
    expect(hasMeaningfulName("12345")).toBe(false);
    expect(hasMeaningfulName("🔥🔥")).toBe(false);
    expect(hasMeaningfulName("Jo")).toBe(true);
    expect(hasMeaningfulName("أحمد هشام")).toBe(true);
    expect(hasMeaningfulName("Aleksandra Wiśniewska-Kowalczyk")).toBe(true);
  });

  it("strips invisible zero-width spoofing chars and validates emails & review text", () => {
    expect(stripControlChars("hello\u200B\u202Eworld")).toBe("helloworld");
    expect(hasMeaningfulText("....", 4)).toBe(false);
    expect(hasMeaningfulText("أكل تحفة", 4)).toBe(true);
    expect(isValidEmailAddress("guest@krave.eg")).toBe(true);
    expect(isValidEmailAddress("bad@email")).toBe(false);
  });
});
