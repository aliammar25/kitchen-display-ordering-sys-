/** Single dish row in the shared table bag with quantity stepper, duplicate, and remove actions. */
import type { ReactNode } from "react";
import {
  computeCartItemLinePiasters,
  type AvatarStyle,
  type SharedCartItem,
} from "@/app/store/store-context";
import {
  Add01Icon,
  AppIcon,
  Delete02Icon,
  LockIcon,
  MinusSignIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { DishImage } from "@/components/shared/DishImage";
import { Button } from "@/components/ui/button";
import { AddForMeButton } from "@/features/table/AddForMeButton";
import { formatTableDisplayName } from "@/domain/display-name";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

export interface TableDishRowProps {
  readonly item: SharedCartItem;
  readonly ownerAvatarStyle?: AvatarStyle;
  readonly ownerAvatarImageUrl?: string;
  readonly isMine: boolean;
  readonly isUnavailable?: boolean;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
  readonly seatedCount: number;
  readonly isConfirmingDelete: boolean;
  readonly onUpdateQty: (lineId: string, delta: number) => void;
  readonly onRequestDelete: (lineId: string) => void;
  readonly onCancelDelete: () => void;
  readonly onConfirmDelete: (lineId: string) => void;
  readonly onDuplicateForMe: (item: SharedCartItem) => void;
  /** Shown under the row, e.g. a tablemate's request to remove the dish. */
  readonly footer?: ReactNode;
}

export function TableDishRow({
  item,
  ownerAvatarStyle,
  ownerAvatarImageUrl,
  isMine,
  isUnavailable = false,
  isAr,
  locale,
  seatedCount,
  isConfirmingDelete,
  onUpdateQty,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onDuplicateForMe,
  footer,
}: TableDishRowProps) {
  const shortOwnerName = formatTableDisplayName(item.ownerName, 14);
  const ownerLabel = `${shortOwnerName}${isMine ? (isAr ? " · أنت" : " · You") : ""}`;
  const isMultiDiner = seatedCount > 1;

  const row = (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl p-3 transition-colors duration-150 sm:flex-row sm:items-start",
        isUnavailable
          ? "bg-destructive/[0.06] ring-1 ring-destructive/20"
          : isMine
            ? "bg-surface-tint/60"
            : "bg-surface-tint",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <DishImage
          src={item.image}
          alt={isAr ? item.nameAr : item.nameEn}
          grayscale={isUnavailable}
          className="size-14 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              title={isAr ? item.nameAr : item.nameEn}
              className={cn(
                "min-w-0 truncate text-sm font-bold",
                isUnavailable ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {isAr ? item.nameAr : item.nameEn}
            </span>
            {isUnavailable ? (
              <span className="shrink-0 rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-bold text-destructive">
                {isAr ? "نفدت الكمية" : "Sold Out"}
              </span>
            ) : null}
            {isMultiDiner ? (
              <span
                title={ownerLabel}
                className="inline-flex max-w-[172px] shrink-0 items-center gap-1.5 text-xs font-normal text-muted-foreground"
              >
                <AvatarDot
                  avatarId={item.ownerAvatarId}
                  name={item.ownerName}
                  mode={ownerAvatarStyle}
                  imageUrl={ownerAvatarImageUrl}
                  size="xs"
                  className="size-4 shrink-0"
                />
                <span
                  className={cn(
                    "min-w-0 truncate",
                    isMine && "font-bold text-primary-ink",
                  )}
                >
                  {shortOwnerName}
                  {isMine ? (isAr ? " · أنت" : " · You") : ""}
                </span>
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">
            {isAr ? item.requiredOption.labelAr : item.requiredOption.labelEn}
            {item.extras.length > 0
              ? ` + ${item.extras
                  .map((e) => (isAr ? e.labelAr : e.labelEn))
                  .join(", ")}`
              : ""}
          </p>

          {item.note ? (
            <p className="mt-1 [overflow-wrap:anywhere] text-xs text-primary-ink italic">
              &ldquo;{item.note}&rdquo;
            </p>
          ) : null}
        </div>
      </div>

      {/* Controls & Price Column */}
      <div className="flex items-center justify-between gap-3 pt-1 sm:flex-col sm:items-end sm:justify-between sm:pt-0">
        <bdi
          dir="ltr"
          className={cn(
            "shrink-0 text-sm font-bold tabular-price",
            isUnavailable
              ? "text-muted-foreground line-through"
              : "text-foreground",
          )}
        >
          {formatEgp(computeCartItemLinePiasters(item), locale)}
        </bdi>

        {isMine ? (
          isUnavailable ? (
            <Button
              type="button"
              variant="destructive"
              size="xs"
              className="rounded-full font-bold"
              onClick={() => onConfirmDelete(item.lineId)}
            >
              <AppIcon icon={Delete02Icon} size={12} data-icon="inline-start" />
              <span>{isAr ? "حذف" : "Remove"}</span>
            </Button>
          ) : isConfirmingDelete ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="rounded-full font-bold"
                onClick={() => onConfirmDelete(item.lineId)}
              >
                {isAr ? "تأكيد الحذف" : "Remove"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="rounded-full"
                onClick={onCancelDelete}
              >
                {isAr ? "تراجع" : "Keep"}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="secondary"
                size="icon-xs"
                className="rounded-full bg-raised hover:bg-secondary"
                aria-label={isAr ? "تقليل" : "Decrease"}
                onClick={() => {
                  if (item.quantity === 1) {
                    onRequestDelete(item.lineId);
                  } else {
                    onUpdateQty(item.lineId, -1);
                  }
                }}
              >
                <AppIcon icon={MinusSignIcon} size={12} />
              </Button>
              <span className="min-w-5 text-center text-xs font-bold tabular-price">
                {item.quantity}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="icon-xs"
                className="rounded-full bg-raised hover:bg-secondary"
                disabled={item.quantity >= 20}
                aria-label={isAr ? "زيادة" : "Increase"}
                onClick={() => onUpdateQty(item.lineId, 1)}
              >
                <AppIcon icon={Add01Icon} size={12} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={isAr ? "حذف الطبق" : "Remove dish"}
                onClick={() => onRequestDelete(item.lineId)}
                className="rounded-full text-muted-foreground hover:text-destructive"
              >
                <AppIcon icon={Delete02Icon} size={13} />
              </Button>
            </div>
          )
        ) : (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground tabular-price">
              <AppIcon icon={LockIcon} size={12} />
              <span>{item.quantity}×</span>
            </span>
            {!isUnavailable ? (
              <AddForMeButton
                isAr={isAr}
                dishName={isAr ? item.nameAr : item.nameEn}
                onConfirm={() => onDuplicateForMe(item)}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
  return footer ? (
    <div className="flex flex-col gap-1.5">
      {row}
      <div className="flex flex-col px-3">{footer}</div>
    </div>
  ) : (
    row
  );
}
