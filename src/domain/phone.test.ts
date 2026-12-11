/** Tests for Phone. */
import { describe, expect, it } from "vitest";
import { normalizeEgyptianMobile } from "./phone";

describe("normalizeEgyptianMobile", () => {
  it("normalizes valid Egyptian carrier prefixes with or without +20", () => {
    expect(normalizeEgyptianMobile("01094827153")).toBe("01094827153");
    expect(normalizeEgyptianMobile("+20 11 4829 3710")).toBe("01148293710");
    expect(normalizeEgyptianMobile("2012-8492-1034")).toBe("01284921034");
    expect(normalizeEgyptianMobile("01559283741")).toBe("01559283741");
  });

  it("rejects spoofed, repeating, sequential, and non-Egyptian numbers", () => {
    expect(normalizeEgyptianMobile("01000000000")).toBeNull();
    expect(normalizeEgyptianMobile("01111111111")).toBeNull();
    expect(normalizeEgyptianMobile("01010101010")).toBeNull();
    expect(normalizeEgyptianMobile("01012345678")).toBeNull();
    expect(normalizeEgyptianMobile("01023456789")).toBeNull();
    expect(normalizeEgyptianMobile("01312345678")).toBeNull();
    expect(normalizeEgyptianMobile("12345")).toBeNull();
  });
});
