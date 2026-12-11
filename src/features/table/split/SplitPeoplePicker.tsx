/** "Split equally" people picker: tick who's in, untick a ghost seat or a kid who pays nothing. The payer is always in; at least 2 people are needed. */
import { AvatarDot } from "@/components/shared/AvatarDot";
import { AppIcon, Tick02Icon } from "@/components/icons";
import type { TableDiner } from "@/domain/contracts";
import { formatTableDisplayName } from "@/domain/display-name";
import { formatEgp, splitEquallyPiasters } from "@/domain/money";
import { cn } from "@/lib/utils";
import { toggleSplitDinerId } from "./splitPeople";

export interface SplitPeoplePickerProps {
  readonly diners: ReadonlyArray<TableDiner>;
  readonly payerDinerId: string;
  readonly selectedIds: ReadonlyArray<string>;
  readonly onChange: (ids: ReadonlyArray<string>) => void;
  readonly locale: "en" | "ar";
  /** Full check including tip, so "each pays" matches the server split. */
  readonly totalPiasters: number;
}

export function SplitPeoplePicker(props: SplitPeoplePickerProps) {
  const isAr = props.locale === "ar";
  const selected = props.selectedIds;
  const tickedCount = props.diners.filter(
    (diner) => diner.id === props.payerDinerId || selected.includes(diner.id),
  ).length;
  const eachPays =
    tickedCount > 0 && props.totalPiasters > 0
      ? (splitEquallyPiasters(props.totalPiasters, tickedCount)[0] ?? 0)
      : 0;
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface-tint px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold text-muted-foreground">
          {isAr ? "مين داخل في التقسيم؟" : "Who's in the split?"}
        </span>
        {tickedCount >= 2 ? (
          <span className="text-xs font-bold text-foreground">
            {isAr
              ? `كل واحد يدفع ${formatEgp(eachPays, "ar")}`
              : `Each pays ${formatEgp(eachPays, "en")}`}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        {props.diners.map((diner) => {
          const isPayer = diner.id === props.payerDinerId;
          const ticked = isPayer || selected.includes(diner.id);
          return (
            <button
              key={diner.id}
              type="button"
              role="checkbox"
              aria-checked={ticked}
              aria-label={`${formatTableDisplayName(diner.name, 20)}${isPayer ? (isAr ? " (أنت)" : " (you)") : ""}`}
              disabled={isPayer}
              onClick={() =>
                props.onChange(
                  toggleSplitDinerId(selected, diner.id, props.payerDinerId),
                )
              }
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-start text-sm transition-colors",
                ticked ? "bg-primary/10 text-foreground" : "text-muted-foreground",
                isPayer && "cursor-default",
              )}
            >
              <AvatarDot
                avatarId={diner.avatarId}
                name={diner.name}
                imageUrl={diner.avatarImageUrl}
                mode={diner.avatarStyle ?? "face"}
                size="sm"
              />
              <span className="min-w-0 flex-1 truncate font-bold">
                {formatTableDisplayName(diner.name, 20)}
                {isPayer ? (isAr ? " · أنت" : " · you") : ""}
              </span>
              {ticked ? (
                <AppIcon icon={Tick02Icon} size={18} className="shrink-0 text-primary" />
              ) : (
                <span className="size-[18px] shrink-0 rounded-full border-2 border-muted-foreground/40" />
              )}
            </button>
          );
        })}
      </div>
      {tickedCount < 2 ? (
        <span role="alert" className="text-xs font-bold text-destructive">
          {isAr ? "اختار شخصين على الأقل" : "Pick at least 2 people"}
        </span>
      ) : null}
    </div>
  );
}
