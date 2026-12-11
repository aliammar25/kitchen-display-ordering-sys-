/** Admin panel for promoting registered customer accounts into staff roles. */
import { useMemo, useState } from "react";
import { AppIcon, ArrowDown01Icon, Search01Icon } from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StaffMemberSummary } from "@/data/api";
import type { MemberRole } from "@/domain/contracts";
import { cn } from "@/lib/utils";

export function GuestPromotionSection({
  guests,
  actorIsOwner,
  updatingId,
  isAr,
  onPromote,
  onRemove,
}: {
  readonly guests: ReadonlyArray<StaffMemberSummary>;
  readonly actorIsOwner: boolean;
  readonly updatingId: string | null;
  readonly isAr: boolean;
  readonly onPromote: (member: StaffMemberSummary, role: MemberRole) => void;
  readonly onRemove: (member: StaffMemberSummary) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState<StaffMemberSummary | null>(
    null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return guests;
    }
    return guests.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [guests, query]);

  if (guests.length === 0) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start transition-colors hover:bg-surface-tint/60"
      >
        <span className="text-sm font-bold text-foreground tabular-price">
          {isAr
            ? `ترقية حساب ضيف مسجل إلى طاقم (${guests.length})`
            : `Promote Registered Guest (${guests.length})`}
        </span>
        <AppIcon
          icon={ArrowDown01Icon}
          size={16}
          className={cn(
            "shrink-0 text-muted-foreground transition-transform duration-200",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded ? (
        <div className="px-2 pb-2">
          <div className="px-3 pb-3">
            <div className="relative max-w-xs">
              <AppIcon
                icon={Search01Icon}
                size={14}
                className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isAr
                    ? "ابحث باسم أو إيميل الضيف..."
                    : "Search guest name or email..."
                }
                className="h-9 rounded-full bg-surface-tint ps-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            {filtered.slice(0, 25).map((guest) => (
              <div
                key={guest.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-xs transition-colors hover:bg-surface-tint/60"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarDot
                    avatarId={guest.avatarId}
                    name={guest.name}
                    mode={guest.avatarStyle}
                    imageUrl={guest.avatarImageUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <span className="block truncate font-bold text-foreground">
                      {guest.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {guest.email}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={updatingId === guest.id}
                    onClick={() => onPromote(guest, "kitchen")}
                    className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "+ مطبخ" : "+ Kitchen"}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={updatingId === guest.id}
                    onClick={() => onPromote(guest, "floor")}
                    className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "+ صالة" : "+ Floor"}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={updatingId === guest.id}
                    onClick={() => onPromote(guest, "cashier")}
                    className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "+ كاشير" : "+ Cashier"}
                  </Button>
                  {actorIsOwner ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={updatingId === guest.id}
                      onClick={() => onPromote(guest, "admin")}
                      className="h-7 rounded-full bg-primary/12 px-2.5 text-xs font-bold text-primary-ink hover:bg-primary/20 dark:text-primary"
                    >
                      {isAr ? "+ مدير" : "+ Admin"}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={updatingId === guest.id}
                    aria-label={
                      isAr
                        ? `حذف: امسح حساب ${guest.email}`
                        : `Remove: delete the account for ${guest.email}`
                    }
                    onClick={() => setPendingRemoval(guest)}
                    className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-destructive transition-colors hover:bg-destructive/12"
                  >
                    {isAr ? "حذف" : "Remove"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={pendingRemoval !== null}
        onOpenChange={(next) => !next && setPendingRemoval(null)}
        tone="destructive"
        busy={updatingId === pendingRemoval?.id}
        title={
          pendingRemoval
            ? isAr
              ? `حذف حساب ${pendingRemoval.email}؟`
              : `Delete the account for ${pendingRemoval.email}?`
            : ""
        }
        description={
          isAr
            ? "بيانات الحساب هتتمسح والوصول هيتقفل، بس سجل الطلبات هيفضل زي ما هو."
            : "The personal data is scrubbed and the account is locked. The order history stays intact."
        }
        confirmLabel={isAr ? "امسح الحساب" : "Delete account"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
        onConfirm={() => {
          if (pendingRemoval) {
            onRemove(pendingRemoval);
            setPendingRemoval(null);
          }
        }}
      />
    </div>
  );
}
