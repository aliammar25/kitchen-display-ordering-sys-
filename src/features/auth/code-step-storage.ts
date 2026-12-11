/** Persists the email-code step (never the code itself) so a reload mid-sign-in resumes it. */

export const CODE_STEP_STORAGE_KEY = "krave-signin-code-step-v1";
export const CODE_STEP_TTL_MS = 10 * 60 * 1000;
/** Past this, an abandoned sign-in is forgotten instead of greeting a later visit with "expired". */
export const CODE_STEP_FORGET_MS = 60 * 60 * 1000;

export interface SavedCodeStep {
  readonly email: string;
  readonly sentAtMs: number;
  readonly portal: "customer" | "staff";
}

export function isCodeStepFresh(entry: SavedCodeStep, nowMs: number): boolean {
  return nowMs - entry.sentAtMs < CODE_STEP_TTL_MS;
}

/** The saved step, classified fresh/stale against the 10-minute code lifetime. */
export function loadCodeStep(
  nowMs: number,
  portal: SavedCodeStep["portal"],
): { readonly entry: SavedCodeStep; readonly fresh: boolean } | null {
  try {
    const raw = window.sessionStorage.getItem(CODE_STEP_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SavedCodeStep>;
    if (typeof parsed.email !== "string" || typeof parsed.sentAtMs !== "number") {
      return null;
    }
    const entry: SavedCodeStep = {
      email: parsed.email,
      sentAtMs: parsed.sentAtMs,
      portal: parsed.portal === "staff" ? "staff" : "customer",
    };
    if (entry.portal !== portal || nowMs - entry.sentAtMs >= CODE_STEP_FORGET_MS) {
      return null;
    }
    return { entry, fresh: isCodeStepFresh(entry, nowMs) };
  } catch {
    return null;
  }
}

export function saveCodeStep(entry: SavedCodeStep): void {
  try {
    window.sessionStorage.setItem(CODE_STEP_STORAGE_KEY, JSON.stringify(entry));
  } catch {
  }
}

export function clearCodeStep(): void {
  try {
    window.sessionStorage.removeItem(CODE_STEP_STORAGE_KEY);
  } catch {
  }
}
