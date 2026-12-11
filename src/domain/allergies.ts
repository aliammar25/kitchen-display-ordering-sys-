/** Canonical food-safety allergy detector shared across Cart Checkout, Stripe Checkout, and KDS Ticket Alerts. */
const ENGLISH_SINGLE_ALLERGEN_TOKENS: ReadonlySet<string> = new Set([
  "allergy",
  "allergies",
  "allergic",
  "anaphylaxis",
  "anaphylactic",
  "epipen",
  "peanut",
  "peanuts",
  "nut",
  "nuts",
  "almond",
  "almonds",
  "walnut",
  "walnuts",
  "cashew",
  "cashews",
  "pistachio",
  "pistachios",
  "hazelnut",
  "hazelnuts",
  "pecan",
  "pecans",
  "macadamia",
  "gluten",
  "wheat",
  "celiac",
  "coeliac",
  "dairy",
  "milk",
  "lactose",
  "cheese",
  "whey",
  "casein",
  "sesame",
  "tahini",
  "shellfish",
  "shrimp",
  "shrimps",
  "prawn",
  "prawns",
  "crab",
  "crabs",
  "lobster",
  "lobsters",
  "fish",
  "seafood",
  "soy",
  "soya",
  "soybean",
  "soybeans",
  "egg",
  "eggs",
  "mustard",
  "sulfite",
  "sulfites",
  "sulphite",
  "sulphites",
  "strawberry",
  "strawberries",
]);

const ENGLISH_PHRASE_ALLERGENS: ReadonlyArray<string> = [
  "tree nut",
  "tree nuts",
  "pine nut",
  "pine nuts",
  "nut free",
  "dairy free",
  "gluten free",
  "egg free",
  "soy free",
  "peanut free",
];

const ARABIC_ALLERGEN_TERMS: ReadonlyArray<string> = [
  "حساسيه",
  "مكسرات",
  "فول سوداني",
  "فول سودانيه",
  "سوداني",
  "سودانيه",
  "بندق",
  "بندقيه",
  "لوز",
  "فستق",
  "كاجو",
  "عين جمل",
  "جلوتين",
  "غلوتين",
  "قمح",
  "البان",
  "حليب",
  "لبن",
  "لاكتوز",
  "جبن",
  "جبنه",
  "سمسم",
  "سمسميه",
  "طحينه",
  "قشريات",
  "قشريه",
  "جمبري",
  "روبيان",
  "كابوريا",
  "استاكوزا",
  "سمك",
  "اسماك",
  "ماكولات بحريه",
  "صويا",
  "بيض",
  "خردل",
  "مسترده",
  "فراوله",
  "كبريتيت",
];

const ARABIC_PROCLITIC_PREFIXES: ReadonlyArray<string> = [
  "",
  "ال",
  "ب",
  "بال",
  "ل",
  "لل",
  "و",
  "وال",
  "ف",
  "فال",
  "ك",
  "كال",
];

export const ALLERGY_KEYWORD_REGEX =
  /\b(?:allerg(?:y|ies|ic)|anaphylax\w*|epipen|peanuts?|tree\s+nuts?|nuts?|almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|macadamia|gluten|wheat|c(?:e|oe)liac|dairy|milk|lactose|cheese|whey|casein|sesame|tahini|shellfish|shrimps?|prawns?|crabs?|lobsters?|fish|seafood|soy(?:a|beans?)?|eggs?|mustard|sul(?:f|ph)ites?|strawberr(?:y|ies))\b|حساسي[ةه]|مكسرات|فول\s+سوداني[ةه]?|سوداني[ةه]?|بندقي?[ةه]?|لوز|فستق|كاجو|جلوتين|غلوتين|قمح|ألبان|البان|حليب|لبن|لاكتوز|جبن[ةه]?|سمسمي?[ةه]?|طحين[ةه]|قشري(?:ات|[ةه])|جمبري|روبيان|سمك[ةه]?|أسماك|اسماك|صويا|بيض[ةه]?|خردل|مسترد[ةه]|فراول[ةه]/i;

function normalizeForAllergyScan(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll(/[\u064B-\u065F\u0670]/g, "")
    .replaceAll(/[أإآ]/g, "ا")
    .replaceAll("ة", "ه")
    .replaceAll("ى", "ي")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

function matchesArabicAllergenToken(token: string, arTerm: string): boolean {
  for (const prefix of ARABIC_PROCLITIC_PREFIXES) {
    if (!token.startsWith(prefix)) {
      continue;
    }
    const stem = token.slice(prefix.length);
    if (stem === arTerm || stem === `${arTerm}ه`) {
      return true;
    }
  }
  return false;
}

export function containsAllergyKeyword(raw: string): boolean {
  const normalized = normalizeForAllergyScan(raw);
  if (!normalized) {
    return false;
  }

  for (const phrase of ENGLISH_PHRASE_ALLERGENS) {
    if (` ${normalized} `.includes(` ${phrase} `)) {
      return true;
    }
  }

  const tokens = normalized.split(" ");
  for (const token of tokens) {
    if (ENGLISH_SINGLE_ALLERGEN_TOKENS.has(token)) {
      return true;
    }
  }

  for (const arTerm of ARABIC_ALLERGEN_TERMS) {
    if (arTerm.includes(" ")) {
      if (` ${normalized} `.includes(` ${arTerm} `)) {
        return true;
      }
    } else if (
      tokens.some((token) => matchesArabicAllergenToken(token, arTerm))
    ) {
      return true;
    }
  }

  return false;
}

export function extractOrderAllergyAlert(
  notes: ReadonlyArray<string>,
  explicitAlert?: string,
  accountDietaryNote?: string,
): string | undefined {
  const parts: Array<string> = [];
  const seen = new Set<string>();
  const pushUnique = (raw: string | undefined) => {
    const cleaned = raw?.trim();
    if (!cleaned) {
      return;
    }
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      parts.push(cleaned);
    }
  };

  pushUnique(explicitAlert);
  pushUnique(accountDietaryNote);
  for (const rawNote of notes) {
    const trimmed = rawNote.trim();
    if (trimmed.length > 0 && containsAllergyKeyword(trimmed)) {
      pushUnique(trimmed);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function dietaryNotesForLines(
  lines: ReadonlyArray<{ readonly ownerDinerId?: string }>,
  diners: ReadonlyArray<{ readonly id: string; readonly dietaryNote?: string }>,
  myDinerId: string,
  myAccountNote: string | undefined,
): string | undefined {
  const owners = new Set(lines.map((line) => line.ownerDinerId));
  const notes = new Set<string>();
  const mine = myAccountNote ?? diners.find((diner) => diner.id === myDinerId)?.dietaryNote;
  if (owners.has(myDinerId) && mine?.trim()) {
    notes.add(mine.trim());
  }
  for (const diner of diners) {
    if (diner.id !== myDinerId && owners.has(diner.id) && diner.dietaryNote?.trim()) {
      notes.add(diner.dietaryNote.trim());
    }
  }
  return notes.size > 0 ? [...notes].join(" · ") : undefined;
}
