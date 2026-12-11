/** Shared display-name & avatar-initials rules for Krave tables, navbar pills, and accounts. - Display names keep at most 2 name parts and 24 characters, cut only between words. Compound names ("Abd El Rahman", "عبد الله", "نور الدين") count as one part. - Table & seat badges compact long names to "First L." so names never clip awkwardly. */

export const MAX_DISPLAY_NAME_LENGTH = 24;
export const MAX_LEGAL_NAME_LENGTH = 40;

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

const NAME_JOIN_NEXT = new Set([
  "abd",
  "abdel",
  "abdul",
  "abu",
  "abo",
  "el",
  "al",
  "عبد",
  "ابو",
  "أبو",
]);
const NAME_JOIN_PREVIOUS = new Set([
  "eldin",
  "eddin",
  "uddin",
  "allah",
  "الدين",
  "الله",
  "الإسلام",
  "الاسلام",
]);

export function groupNameParts(raw: string): Array<string> {
  const parts: Array<string> = [];
  let joinNext = false;
  for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
    const lower = word.toLowerCase();
    const last = parts.length - 1;
    if (last >= 0 && (joinNext || NAME_JOIN_PREVIOUS.has(lower))) {
      parts[last] = `${parts[last]} ${word}`;
    } else {
      parts.push(word);
    }
    joinNext = NAME_JOIN_NEXT.has(lower);
  }
  return parts;
}

export function sanitizeDisplayName(raw: string): string {
  const parts = groupNameParts(raw).slice(0, 2);
  let name = "";
  for (const part of parts) {
    const next = name ? `${name} ${part}` : part;
    if (Array.from(next).length > MAX_DISPLAY_NAME_LENGTH) {
      break;
    }
    name = next;
  }
  return (
    name ||
    Array.from(parts[0] ?? "")
      .slice(0, MAX_DISPLAY_NAME_LENGTH)
      .join("")
      .replace(/[\u200d\p{M}]+$/u, "")
      .trim()
  );
}

export function formatTableDisplayName(raw: string, maxChars = 16): string {
  const words = groupNameParts(raw).slice(0, 2);
  if (words.length === 0) {
    return "Guest";
  }
  const first = words[0]!;
  const firstClusters = extractGraphemes(first);
  if (words.length === 1) {
    return firstClusters.length > maxChars
      ? `${firstClusters.slice(0, maxChars - 1).join("")}…`
      : first;
  }
  const second = words[1]!;
  const twoWords = `${first} ${second}`;
  if (extractGraphemes(twoWords).length <= maxChars) {
    return twoWords;
  }
  const secondInitial = extractGraphemes(second)[0]?.toUpperCase() ?? "";
  const compact = secondInitial ? `${first} ${secondInitial}.` : first;
  if (extractGraphemes(compact).length <= maxChars) {
    return compact;
  }
  return firstClusters.length > maxChars
    ? `${firstClusters.slice(0, maxChars - 1).join("")}…`
    : first;
}

const NAME_SUFFIXES = new Set([
  "jr",
  "jr.",
  "sr",
  "sr.",
  "ii",
  "iii",
  "iv",
  "v",
  "phd",
  "md",
]);

const GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function extractGraphemes(text: string): Array<string> {
  if (GRAPHEME_SEGMENTER) {
    return Array.from(GRAPHEME_SEGMENTER.segment(text), (item) => item.segment);
  }
  return Array.from(text);
}

function firstLetterGrapheme(word: string): string {
  const graphemes = extractGraphemes(word);
  return (
    graphemes.find((g) => /\p{L}/u.test(g)) ??
    graphemes.find((g) => /\p{N}/u.test(g)) ??
    ""
  );
}

export function getNameInitials(
  displayName: string,
  firstName?: string,
  lastName?: string,
): string {
  const f = firstName?.trim() ?? "";
  const l = lastName?.trim() ?? "";
  let firstChar = "";
  let secondChar = "";

  if (f && l) {
    firstChar = firstLetterGrapheme(f);
    secondChar = firstLetterGrapheme(l);
  } else {
    const rawWords = displayName.trim().split(/\s+/).filter(Boolean);
    const meaningfulWords = rawWords.filter(
      (word) =>
        !NAME_SUFFIXES.has(word.toLowerCase()) &&
        firstLetterGrapheme(word).length > 0,
    );
    const words = meaningfulWords.length > 0 ? meaningfulWords : rawWords;
    if (words.length >= 2) {
      firstChar = firstLetterGrapheme(words[0]!);
      secondChar = firstLetterGrapheme(words.at(-1)!);
    } else if (words.length === 1) {
      const letters = extractGraphemes(words[0]!).filter((g) =>
        /\p{L}|\p{N}/u.test(g),
      );
      firstChar = letters[0] ?? "";
      if (firstChar && !ARABIC_CHAR_RE.test(firstChar) && letters[1]) {
        secondChar = letters[1];
      }
    }
  }

  if (!firstChar && !secondChar) {
    return "K";
  }
  if (!firstChar) {
    return secondChar.toUpperCase();
  }
  if (!secondChar) {
    return firstChar.toUpperCase();
  }
  const isArabic =
    ARABIC_CHAR_RE.test(firstChar) || ARABIC_CHAR_RE.test(secondChar);
  return isArabic
    ? `${firstChar} ${secondChar}`
    : `${firstChar}${secondChar}`.toUpperCase();
}

export function formatTablemateCount(count: number, isAr: boolean): string {
  if (count <= 0) {
    return "";
  }
  if (isAr) {
    return count === 1 ? "ضيف واحد" : count === 2 ? "ضيفين" : `${count} ضيوف`;
  }
  return `${count} ${count === 1 ? "guest" : "guests"}`;
}
