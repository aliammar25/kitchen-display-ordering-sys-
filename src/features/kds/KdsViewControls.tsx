/** Kitchen pass view controls: recently-fulfilled view, ticket density, and the mobile advisory. */
import { useState } from "react";
import { AppIcon, Cancel01Icon } from "@/components/icons";

const MOBILE_WARNING_STORAGE_KEY = "kds-mobile-warning-dismissed";
const DENSITY_STORAGE_KEY = "kds-ticket-density";

export type KdsTicketDensity = "comfortable" | "compact";

function readStoredFlag(key: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeStoredFlag(key: string): void {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
  }
}

function readSessionFlag(key: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSessionFlag(key: string): void {
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
  }
}

export function KdsMobileAdvisory({
  isAr,
  onDismiss,
}: {
  readonly isAr: boolean;
  readonly onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-40 lg:hidden"
    >
      <div className="flex items-start gap-3 rounded-[20px] bg-zinc-950/95 p-3 text-xs font-bold text-white shadow-2xl backdrop-blur-md">
        <span
          aria-hidden="true"
          className="mt-1 size-2 shrink-0 rounded-full bg-amber-400"
        />
        <p className="min-w-0 flex-1 leading-relaxed">
          {isAr
            ? "شاشة المطبخ بتشتغل أحسن على شاشة كبيرة. تقدر تستخدمها دلوقتي، بس عرض سطح المكتب أوضح."
            : "The kitchen pass is designed for a big screen. It still works here, but desktop is clearer."}
        </p>
        <button
          type="button"
          aria-label={isAr ? "إخفاء التنبيه" : "Dismiss screen advisory"}
          onClick={onDismiss}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <AppIcon icon={Cancel01Icon} size={13} />
        </button>
      </div>
    </div>
  );
}

export function useKdsMobileAdvisoryDismissed() {
  const [dismissed, setDismissed] = useState(() =>
    readSessionFlag(MOBILE_WARNING_STORAGE_KEY),
  );

  const dismiss = () => {
    writeSessionFlag(MOBILE_WARNING_STORAGE_KEY);
    setDismissed(true);
  };

  return { dismissed, dismiss };
}

export function useKdsTicketDensity() {
  const [density, setDensity] = useState<KdsTicketDensity>(() =>
    readStoredFlag(DENSITY_STORAGE_KEY) ? "compact" : "comfortable",
  );

  const toggleDensity = () => {
    setDensity((previous) => {
      const next = previous === "comfortable" ? "compact" : "comfortable";
      if (next === "compact") {
        writeStoredFlag(DENSITY_STORAGE_KEY);
      } else {
        try {
          window.localStorage.removeItem(DENSITY_STORAGE_KEY);
        } catch {
        }
      }
      return next;
    });
  };

  return { density, toggleDensity };
}
