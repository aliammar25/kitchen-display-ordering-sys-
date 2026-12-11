/** "My items" checkout: whose dishes this payment covers. A guest always pays their own and can tick friends to pay for theirs too (for example a friend whose phone died). Cashier or admin at the table pays for one chosen guest instead. */
import {
  computeCartItemLinePiasters,
  isCartItemOwnedByCurrentDiner,
  type SharedCartItem,
  type TableSessionState,
  type UserAccount,
} from "@/app/store/store-context";
import { formatTableDisplayName } from "@/domain/display-name";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

export function PayForChips(props: {
  readonly session: TableSessionState;
  readonly cart: ReadonlyArray<SharedCartItem>;
  readonly account: UserAccount | null;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
  /** Staff only: the one guest being paid for (null = themselves). */
  readonly payForDinerId: string | null;
  readonly onPickStaffTarget: (dinerId: string | null) => void;
  /** Guests: friends whose dishes are added to their own. */
  readonly coverDinerIds: ReadonlyArray<string>;
  readonly onToggleCover: (dinerId: string) => void;
}) {
  const { session, cart, account, isAr, locale } = props;
  const isStaff = account?.role === "cashier" || account?.role === "admin";
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface-tint px-3.5 py-3">
      <span className="text-xs font-bold text-muted-foreground">
        {isStaff
          ? isAr
            ? "اختار الضيف اللي هتدفع أطباقه:"
            : "Choose the guest whose dishes you're paying for:"
          : isAr
            ? "تدفع أطباقك، وتقدر تدفع لصاحبك كمان (مثلاً لو موبايله فصل):"
            : "You pay for your dishes. Tap a friend to pay for theirs too (e.g. their phone died):"}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {session.diners.map((diner) => {
          const subtotal = cart
            .filter((it) =>
              diner.isYou
                ? isCartItemOwnedByCurrentDiner(it, session, account)
                : it.ownerDinerId === diner.id,
            )
            .reduce((sum, it) => sum + computeCartItemLinePiasters(it), 0);
          const selected = isStaff
            ? diner.isYou
              ? props.payForDinerId === null
              : props.payForDinerId === diner.id
            : diner.isYou || props.coverDinerIds.includes(diner.id);
          const locked = !isStaff && diner.isYou;
          return (
            <button
              key={diner.id}
              type="button"
              aria-pressed={selected}
              disabled={locked || subtotal === 0}
              onClick={() =>
                isStaff
                  ? props.onPickStaffTarget(diner.isYou ? null : diner.id)
                  : props.onToggleCover(diner.id)
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
                selected
                  ? "bg-primary/14 text-primary-ink ring-1 ring-primary/35"
                  : "bg-raised text-foreground hover:bg-secondary",
                subtotal === 0 && "opacity-45",
              )}
            >
              <span>
                {formatTableDisplayName(diner.name, 12)}
                {diner.isYou ? (isAr ? " · أنت" : " · You") : ""}
              </span>
              <bdi dir="ltr" className="tabular-price">
                {formatEgp(subtotal, locale)}
              </bdi>
            </button>
          );
        })}
      </div>
    </div>
  );
}
