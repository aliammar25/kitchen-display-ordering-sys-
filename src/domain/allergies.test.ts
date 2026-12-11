/** Tests for Allergies. */
import { describe, expect, it } from "vitest";
import {
  ALLERGY_KEYWORD_REGEX,
  containsAllergyKeyword,
  dietaryNotesForLines,
  extractOrderAllergyAlert,
} from "./allergies";

describe("Food-safety allergy lexicon (containsAllergyKeyword & extractOrderAllergyAlert)", () => {
  it("detects English allergens including plurals, phrases, and punctuation", () => {
    for (const note of [
      "peanuts",
      "no peanuts please",
      "peanut sauce",
      "severe peanut allergy",
      "tree nuts!",
      "almond milk only",
      "walnuts / cashews / pistachios / hazelnuts",
      "dairy free",
      "lactose intolerant",
      "no cheese or milk",
      "no sesame seeds or tahini",
      "shellfish allergy",
      "no shrimp or prawns",
      "fish / seafood allergy",
      "egg-free please",
      "no eggs!",
      "soy sauce sensitivity",
      "celiac gluten-free",
      "wheat allergy",
      "no mustard",
      "sulfites sensitivity",
    ]) {
      expect(containsAllergyKeyword(note)).toBe(true);
      expect(ALLERGY_KEYWORD_REGEX.test(note)).toBe(true);
    }
  });

  it("detects Arabic allergens with feminine endings (ة/ه), Egyptian variants, and prefixes", () => {
    for (const note of [
      "فول سودانية",
      "فول سودانيه",
      "فول سوداني",
      "سوداني",
      "سودانيه",
      "سودانية",
      "زبدة الفول السوداني",
      "زبدة الفول السودانية",
      "قشرية",
      "قشريه",
      "سمسميه",
      "سمسمية",
      "بندقيه",
      "بندقية",
      "البان",
      "ألبان",
      "لبن",
      "حساسية لبن",
      "حساسية فول سوداني",
      "بدون سمسم عشان الحساسية",
      "حساسية ألبان",
      "حساسية جلوتين",
      "جمبري",
      "ممنوع الجمبري والقشريات",
      "روبيان",
      "حساسية روبيان",
      "ممنوع الروبيان",
      "بندق",
      "لوز وفستق ومكسرات",
      "بدون طحينة",
      "حليب أو لاكتوز",
      "سمك",
      "صويا",
      "بيض",
      "فراولة",
      "قمح",
      "no peanuts",
    ]) {
      expect(containsAllergyKeyword(note)).toBe(true);
    }
  });

  it("ignores normal kitchen notes and avoids false positives like donut or eggplant", () => {
    for (const safeNote of [
      "donut",
      "eggplant",
      "extra crispy fries",
      "sauce on the side",
      "well done patty",
      "glazed donut",
      "grilled eggplant",
      "no onions please",
      "بطاطس مقرمشة زيادة",
      "بدون بصل",
      "مشروب ريان",
    ]) {
      expect(containsAllergyKeyword(safeNote)).toBe(false);
    }
  });

  it("merges explicit alerts, account dietary notes, and matching item notes without duplicates", () => {
    expect(
      extractOrderAllergyAlert(["extra crispy fries", "sauce on the side"]),
    ).toBeUndefined();
    expect(
      extractOrderAllergyAlert(["sauce on side"], "Nut allergy"),
    ).toBe("Nut allergy");
    expect(
      extractOrderAllergyAlert(["extra pickles", "no peanuts please"]),
    ).toBe("no peanuts please");
    expect(
      extractOrderAllergyAlert(
        ["no peanuts please", "extra pickles", "جمبري"],
        undefined,
        "No peanuts please",
      ),
    ).toBe("No peanuts please · جمبري");
  });
});

describe("dietaryNotesForLines", () => {
  const diners = [
    { id: "me", dietaryNote: "old copy" },
    { id: "mona", dietaryNote: "Shellfish allergy" },
    { id: "sara", dietaryNote: "Nut allergy" },
  ];

  it("uses the notes of the guests whose dishes are on the ticket", () => {
    expect(dietaryNotesForLines([{ ownerDinerId: "mona" }], diners, "me", "Gluten free")).toBe("Shellfish allergy");
  });

  it("uses my current account note for my own dishes", () => {
    expect(dietaryNotesForLines([{ ownerDinerId: "me" }, { ownerDinerId: "sara" }], diners, "me", "Gluten free")).toBe(
      "Gluten free · Nut allergy",
    );
  });

  it("returns nothing when no owner has a note", () => {
    expect(dietaryNotesForLines([{ ownerDinerId: "ghost" }], diners, "me", undefined)).toBeUndefined();
  });

  it("keeps my own note even before my seat shows up", () => {
    expect(dietaryNotesForLines([{ ownerDinerId: "me" }], [], "me", "Peanut allergy")).toBe("Peanut allergy");
  });
});
