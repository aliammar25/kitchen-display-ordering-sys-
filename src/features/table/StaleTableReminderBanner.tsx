/** Gentle 3-hour session reminder banner for the LOCAL/DEMO backend only. With the Convex backend, visits are governed server-side by the visit release clock (see StillAtTableBanner), so this retired 3h/4h model must never render or auto-end a remote session. */
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { AppIcon, Clock01Icon, Logout01Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { leaveTableWithFeedback } from "@/features/table/leave-table-feedback";
import {
  getCairoServiceStatus,
  SESSION_REMINDER_AFTER_MS,
  shouldAutoEndTableSession,
} from "@/domain/service-hours";

const JOINED_AT_STORAGE_KEY = "krave-table-joined-at-v1";
const SNOOZE_STORAGE_KEY = "krave-table-checkin-snooze-until";

interface StoredJoinStamp {
  readonly key: string;
  readonly joinedAtMs: number;
}

function readStoredJoinTimestamp(sessionKey: string): number | null {
  if (!sessionKey) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(JOINED_AT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredJoinStamp>;
    return parsed.key === sessionKey && typeof parsed.joinedAtMs === "number"
      ? parsed.joinedAtMs
      : null;
  } catch {
    return null;
  }
}

function writeTableJoinTimestamp(sessionKey: string, joinedAtMs: number): void {
  try {
    window.localStorage.setItem(
      JOINED_AT_STORAGE_KEY,
      JSON.stringify({ key: sessionKey, joinedAtMs }),
    );
  } catch {
  }
}

function clearTableJoinTimestamp(): void {
  try {
    window.localStorage.removeItem(JOINED_AT_STORAGE_KEY);
  } catch {
  }
}

function readSnoozeUntil(): number {
  try {
    const raw = window.sessionStorage.getItem(SNOOZE_STORAGE_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function writeSnoozeUntil(timestampMs: number): void {
  try {
    window.sessionStorage.setItem(SNOOZE_STORAGE_KEY, String(timestampMs));
  } catch {
  }
}

function formatElapsedLabel(elapsedMs: number, isAr: boolean): string {
  const hours = Math.max(1, Math.floor(elapsedMs / (60 * 60 * 1000)));
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    if (isAr) {
      return days === 1 ? "أكتر من يوم" : `أكتر من ${days} أيام`;
    }
    return days === 1 ? "over a day ago" : `${days} days ago`;
  }
  if (isAr) {
    return hours === 1 ? "من ساعة" : `من ${hours} ساعات`;
  }
  return `${hours}h ago`;
}

export function StaleTableReminderBanner() {
  const { locale } = useAppAppearance();
  const { session, orders, leaveTable, backendMode } = useKraveStore();
  const isLocalDemo = backendMode === "local";
  const isAr = locale === "ar";
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [snoozedUntil, setSnoozedUntil] = useState(() => readSnoozeUntil());
  const autoEndedKeyRef = useRef<string>("");

  const sessionKey = session.isJoined
    ? `${session.tableNumber}:${session.pin}`
    : "";

  const joinedAtMs = readStoredJoinTimestamp(sessionKey);

  const tableOrders = session.isJoined
    ? orders.filter((order) => order.tableNumber === session.tableNumber)
    : [];
  const hasLiveOrder = tableOrders.some(
    (order) => order.status !== "served" && order.status !== "cancelled",
  );
  const latestOrderActivityMs = tableOrders.reduce(
    (latest, order) => Math.max(latest, order.paidAtMs ?? 0, order.createdAtMs),
    0,
  );
  const staySeatedAnchorMs =
    snoozedUntil > SESSION_REMINDER_AFTER_MS
      ? snoozedUntil - SESSION_REMINDER_AFTER_MS
      : 0;
  const lastActivityAtMs =
    joinedAtMs !== null
      ? Math.max(joinedAtMs, latestOrderActivityMs, staySeatedAnchorMs)
      : undefined;

  useEffect(() => {
    if (!isLocalDemo) {
      return;
    }
    if (!sessionKey) {
      clearTableJoinTimestamp();
      autoEndedKeyRef.current = "";
      return;
    }
    if (readStoredJoinTimestamp(sessionKey) === null) {
      writeTableJoinTimestamp(sessionKey, Date.now());
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [isLocalDemo, sessionKey]);

  useEffect(() => {
    if (!isLocalDemo || !session.isJoined || !sessionKey || joinedAtMs === null) {
      return;
    }
    const expiry = shouldAutoEndTableSession(joinedAtMs, nowMs, {
      lastActivityAtMs,
      hasLiveOrder,
    });
    if (!expiry.expired || autoEndedKeyRef.current === sessionKey) {
      return;
    }
    autoEndedKeyRef.current = sessionKey;
    const tableNum = session.tableNumber;
    const hours = getCairoServiceStatus(nowMs);
    void leaveTable().then((res) => {
      if (!res.ok) {
        if (res.reason === "active_kitchen_order") {
          toast.add({
            type: "info",
            title: isAr
              ? "يوجد طلب قيد التحضير في المطبخ"
              : "Active order still in the kitchen",
            description: isAr
              ? "بقيت جلستك مفتوحة لأن هناك طلباً مدفوعاً قيد التحضير. انتظر تقديمه أو تواصل مع الطاقم."
              : "Your table stayed open because a paid order is still active. Wait until it is served or check with our team.",
          });
        } else {
          autoEndedKeyRef.current = "";
        }
        return;
      }
      clearTableJoinTimestamp();
      toast.add({
        type: "info",
        title:
          expiry.reason === "max_duration"
            ? isAr
              ? `انتهت جلسة ترابيزة ${tableNum} لعدم النشاط`
              : `Table ${tableNum} session ended after inactivity`
            : isAr
              ? `انتهت جلسة ترابيزة ${tableNum} بعد الإغلاق`
              : `Table ${tableNum} session closed overnight`,
        description:
          expiry.reason === "venue_closed"
            ? isAr
              ? `المطعم مغلق حالياً ويفتح يومياً من ${hours.opensAtLabelAr} حتى ${hours.closesAtLabelAr}. يمكنك تصفح المنيو أو حجز ترابيزة لموعد قادم.`
              : `Krave is currently closed (open daily ${hours.opensAtLabelEn} – ${hours.closesAtLabelEn} Cairo). Browse the menu or reserve a table for your next visit.`
            : isAr
              ? "تم إنهاء جلستك السابقة تلقائياً. امسح رمز الترابيزة أو اختر ترابيزتك عند وصولك."
              : "Your previous service session ended automatically. Pick or scan a table whenever you're back.",
      });
    });
  }, [
    hasLiveOrder,
    isAr,
    isLocalDemo,
    joinedAtMs,
    lastActivityAtMs,
    leaveTable,
    nowMs,
    session.isJoined,
    session.tableNumber,
    sessionKey,
  ]);

  if (!isLocalDemo || !session.isJoined || joinedAtMs === null) {
    return null;
  }

  if (
    shouldAutoEndTableSession(joinedAtMs, nowMs, {
      lastActivityAtMs,
      hasLiveOrder,
    }).expired
  ) {
    return null;
  }

  const elapsedMs = nowMs - (lastActivityAtMs ?? joinedAtMs);
  if (elapsedMs < SESSION_REMINDER_AFTER_MS || nowMs < snoozedUntil) {
    return null;
  }

  const elapsedCopy = formatElapsedLabel(elapsedMs, isAr);

  return (
    <div
      role="status"
      className="mx-auto mt-2 w-full max-w-6xl px-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-primary/10 px-4 py-3 text-xs sm:text-sm">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary-ink dark:text-primary">
            <AppIcon icon={Clock01Icon} size={14} />
          </span>
          <p className="min-w-0 leading-snug text-foreground">
            <span className="font-bold">
              {isAr
                ? `لسه على ترابيزة ${session.tableNumber}؟`
                : `Still at Table ${session.tableNumber}?`}
            </span>{" "}
            <span className="text-muted-foreground">
              {isAr ? `انضميت ${elapsedCopy}.` : `You joined ${elapsedCopy}.`}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => {
              const next = Date.now() + SESSION_REMINDER_AFTER_MS;
              writeSnoozeUntil(next);
              setSnoozedUntil(next);
            }}
            className="h-8 rounded-full bg-card px-3.5 text-xs font-bold hover:bg-card/85"
          >
            {isAr ? "لسه موجود" : "Stay seated"}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="default"
            onClick={() => {
              void leaveTableWithFeedback(leaveTable, isAr);
            }}
            className="h-8 rounded-full px-3.5 text-xs font-bold"
          >
            <AppIcon icon={Logout01Icon} size={12} data-icon="inline-start" />
            <span>{isAr ? "مغادرة الترابيزة" : "Leave table"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
