/** Read-only admin audit log viewer tracking staff and menu actions. */
import { useAppAppearance } from "@/app/locale-context";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import {
  formatAuditAction,
  normalizeAuditSummary,
  type AuditBadgeTone,
} from "@/features/admin/audit-log-labels";
import { STAFF_ROLE_META } from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

const BADGE_TONE_CLASS: Record<AuditBadgeTone, string> = {
  neutral: "bg-surface-tint text-muted-foreground",
  positive: "bg-status-ready-bg text-status-ready",
  warning: "bg-status-prep-bg text-primary-ink dark:text-primary",
  danger: "bg-destructive/12 text-destructive dark:text-[#FF8A84]",
};

export function AdminAuditPanel({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  if (!data.isRemoteBackend) {
    return (
      <div className="rounded-[24px] bg-card p-8 text-center text-sm text-muted-foreground shadow-card">
        {isAr
          ? "سجل المراجعة الحي متاح عند الاتصال بالسيرفر."
          : "Live staff audit logs are recorded when connected to a live backend."}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
      <div className="px-5 pt-5 pb-3">
        <h3 className="text-sm font-bold text-foreground tabular-price">
          {isAr
            ? `آخر ${data.auditLogs.length} عملية للطاقم والإدارة`
            : `Latest ${data.auditLogs.length} privileged actions`}
        </h3>
      </div>

      {data.auditLogs.length === 0 ? (
        <p className="p-6 text-center text-xs text-muted-foreground">
          {isAr
            ? "لا توجد عمليات مسجلة بعد."
            : "No privileged actions recorded yet."}
        </p>
      ) : (
        <div className="flex flex-col gap-1 p-2 pt-0">
          {data.auditLogs.map((entry) => {
            const roleMeta = STAFF_ROLE_META[entry.actorRole];
            const actionDisplay = formatAuditAction(entry.action);
            const cleanSummary = normalizeAuditSummary(entry.summary, isAr);
            const timeStr = new Date(entry.createdAtMs).toLocaleString(
              isAr ? "ar-EG-u-nu-latn" : "en-GB",
              {
                timeZone: "Africa/Cairo",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              },
            );
            return (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl px-3.5 py-3 text-xs transition-colors hover:bg-surface-tint/60"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">
                      {entry.actorName}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs font-bold",
                        entry.actorRole === "cashier"
                          ? "text-status-ready"
                          : entry.actorRole === "customer"
                            ? "text-muted-foreground"
                            : "text-primary-ink dark:text-primary",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          entry.actorRole === "cashier"
                            ? "bg-status-ready"
                            : entry.actorRole === "customer"
                              ? "bg-muted-foreground"
                              : "bg-primary",
                        )}
                      />
                      <span>{isAr ? roleMeta.labelAr : roleMeta.labelEn}</span>
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        BADGE_TONE_CLASS[actionDisplay.tone],
                      )}
                    >
                      {isAr ? actionDisplay.labelAr : actionDisplay.labelEn}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{cleanSummary}</p>
                </div>

                <span className="shrink-0 text-xs text-muted-foreground tabular-price">
                  {timeStr}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
