/** Lists other guests at the table who have nothing in the bag, with a way to clear the seat. An abandoned seat (for example a guest who rejoined from another browser) would otherwise count in an equal split. The server only removes a seat with no bag lines, orders or bill shares. */
import { useState } from "react";
import { useKraveStore, type SharedCartItem, type TableSessionState } from "@/app/store/store-context";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function EmptySeatsNotice({
  session,
  cart,
  isAr,
}: {
  readonly session: TableSessionState;
  readonly cart: ReadonlyArray<SharedCartItem>;
  readonly isAr: boolean;
}) {
  const { removeEmptySeat } = useKraveStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (!removeEmptySeat || cart.length === 0) {
    return null;
  }
  const owners = new Set(cart.map((item) => item.ownerDinerId));
  const emptyDiners = session.diners.filter(
    (diner) => !diner.isYou && diner.seatInUse !== true && !owners.has(diner.id),
  );
  if (emptyDiners.length === 0) {
    return null;
  }

  const remove = async (dinerId: string, name: string) => {
    setBusyId(dinerId);
    setConfirmId(null);
    try {
      const result = await removeEmptySeat(dinerId);
      toast.add({
        type: result.ok ? "info" : "error",
        title: result.ok
          ? isAr
            ? `اتشال كرسي ${name}`
            : `Removed ${name}'s empty seat`
          : result.reason === "seat_in_use"
            ? isAr
              ? `${name} عنده طلبات على الفاتورة، فالكرسي هيفضل.`
              : `${name} has orders on the check, so the seat stays.`
            : isAr
              ? "تعذر شيل الكرسي"
              : "Could not remove the seat",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[20px] bg-surface-tint px-4 py-3 text-xs">
      <p className="text-muted-foreground">
        {isAr
          ? "ضيوف من غير أطباق. لو حد منهم مش قاعد معاكم، شيل الكرسي عشان التقسيم بالتساوي يبقى صح."
          : "Guests with no dishes yet. If someone isn't actually at the table, remove their seat so an equal split stays right."}
      </p>
      <ul className="flex flex-wrap gap-2">
        {emptyDiners.map((diner) => {
          const confirming = confirmId === diner.id;
          return (
            <li key={diner.id} className="inline-flex items-center gap-2 rounded-full bg-card py-1 ps-3 pe-1">
              <span className="font-bold text-foreground">{diner.name}</span>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={busyId === diner.id}
                onClick={() => {
                  if (confirming) {
                    void remove(diner.id, diner.name);
                  } else {
                    setConfirmId(diner.id);
                  }
                }}
                onBlur={() => {
                  if (confirming) {
                    setConfirmId(null);
                  }
                }}
                aria-label={
                  confirming
                    ? isAr
                      ? `أكد شيل كرسي ${diner.name}`
                      : `Confirm removing ${diner.name}'s seat`
                    : isAr
                      ? `شيل كرسي ${diner.name}`
                      : `Remove ${diner.name}'s seat`
                }
                className={
                  confirming
                    ? "h-6 rounded-full bg-destructive px-2.5 text-xs font-bold text-destructive-foreground hover:bg-destructive/90"
                    : "h-6 rounded-full px-2.5 text-xs font-bold text-destructive hover:bg-destructive/10"
                }
              >
                {confirming ? (isAr ? "متأكد؟" : "Sure?") : isAr ? "شيل" : "Remove"}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
