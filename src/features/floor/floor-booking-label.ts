/** How floor staff say a booking's party: "Mona (4)". */

/** Guest name with party size, or null without a name. Digits stay Latin. */
export function bookingGuestLabel(
  name: string | undefined,
  guests: number | undefined,
): string | null {
  const trimmed = name?.trim();
  if (!trimmed) {
    return null;
  }
  if (guests === undefined || !Number.isFinite(guests)) {
    return trimmed;
  }
  return `${trimmed} (${Math.max(0, Math.round(guests))})`;
}
