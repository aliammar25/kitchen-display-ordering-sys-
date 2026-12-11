/** Slide-over shared table bag drawer showing current diner and tablemate items. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  computeCartItemLinePiasters,
  isCartItemOwnedByCurrentDiner,
  useKraveStore,
} from "@/app/store/store-context";
import {
  Add01Icon,
  AppIcon,
  ArrowRight02Icon,
  Delete02Icon,
  GiftIcon,
  LockIcon,
  MinusSignIcon,
  UserGroupIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { DishImage } from "@/components/shared/DishImage";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatTableDisplayName } from "@/domain/display-name";
import { getTablePerkStatus } from "@/domain/table-perk";
import { perkBagMessage } from "@/features/menu/perk-bag-message";
import { formatEgp, splitEquallyPiasters } from "@/domain/money";
import { CartPairingsRail } from "@/features/menu/CartPairingsRail";
import { CartUnavailableBanner } from "@/features/menu/CartUnavailableBanner";
import { partitionCartByAvailability } from "@/features/menu/cart-availability";
import { DishCustomizerDrawer } from "@/features/menu/DishCustomizerDrawer";
import { AddForMeButton } from "@/features/table/AddForMeButton";
import { BagLineRemoval } from "@/features/table/split/BagLineRemoval";
import { cn } from "@/lib/utils";

interface TableCartSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

const PAIRING_IDS: ReadonlyArray<string> = [
  "house-dips-trio",
  "classic-skin-on-fries",
  "hot-crispy-pie",
  "v7-lemon-mint",
];

export function TableCartSheet({ open, onOpenChange }: TableCartSheetProps) {
  const { locale, dir } = useAppAppearance();
  const {
    backendMode, menuDishes,
    session,
    account,
    cart,
    cartItemCount,
    soldOutIds,
    addQuickDish,
    updateCartQty,
    removeCartLine,
    duplicateCartLineForMe,
    clearMyCartItems,
    tablePerk,
    tableSessionOrders,
  } = useKraveStore();
  const isAr = locale === "ar";

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmRemoveLineId, setConfirmRemoveLineId] = useState<string | null>(
    null,
  );
  const [pairingToCustomize, setPairingToCustomize] = useState<MenuDish | null>(
    null,
  );

  const cartAvailability = partitionCartByAvailability(
    cart,
    menuDishes,
    soldOutIds,
  );
  const ownedUnavailableLineIds = cartAvailability.unavailableItems
    .filter((item) => isCartItemOwnedByCurrentDiner(item, session, account))
    .map((item) => item.lineId);
  const payableTotalPiasters = cartAvailability.availableTotalPiasters;
  const blockedByUnavailable =
    cartAvailability.hasUnavailable &&
    (!session.isJoined ||
      ownedUnavailableLineIds.length > 0 ||
      cartAvailability.availableItems.length === 0);

  const handleRemoveUnavailable = (lineIds: ReadonlyArray<string>) => {
    for (const lineId of lineIds) {
      removeCartLine(lineId);
    }
    toast.add({
      type: "info",
      title: isAr
        ? "تم حذف الأصناف غير المتاحة"
        : "Removed unavailable items",
    });
  };

  const dinerCount = Math.max(1, session.diners.length || 1);
  const isMultiDiner = session.isJoined && session.diners.length > 1;
  const equalShare =
    splitEquallyPiasters(payableTotalPiasters, dinerCount)[0] ?? 0;

  const perkStatus = getTablePerkStatus({
    perk: tablePerk,
    sessionOrders: tableSessionOrders,
    bagTotalPiasters: payableTotalPiasters,
  });
  const perkDishName = isAr ? tablePerk?.dishNameAr : tablePerk?.dishNameEn;
  const perkUnlocked = perkStatus.kind === "earned";
  const perkScale =
    perkStatus.kind === "progress" ? perkStatus.ratio : 1;

  const cartDishIds = new Set(cart.map((item) => item.dishId));
  const cartCategories = new Set(
    cart
      .map((item) => menuDishes.find((d) => d.id === item.dishId)?.category)
      .filter(Boolean),
  );

  const preferredPairingOrder: ReadonlyArray<string> = [
    ...(!cartCategories.has("drinks-hot-pies") && !cartCategories.has("hot-drinks")
      ? ["v7-lemon-mint", "sparkling-karkadeh-mint", "specialty-flat-white", "smoked-cinnamon-karak"] : []),
    ...(!cartCategories.has("sides-sharing") ? ["house-dips-trio", "classic-skin-on-fries", "truffle-parmesan-fries"] : []),
    ...(!cartCategories.has("desserts") ? ["hot-crispy-pie", "skillet-chocolate-cookie", "burnt-basque-cheesecake"] : []),
    ...PAIRING_IDS,
  ];
  const seenPairing = new Set<string>();
  const pairings: Array<MenuDish> = [];
  for (const id of preferredPairingOrder) {
    if (seenPairing.has(id) || cartDishIds.has(id) || soldOutIds.includes(id)) {
      continue;
    }
    const dish = menuDishes.find((d) => d.id === id);
    if (dish) {
      seenPairing.add(id);
      pairings.push(dish);
    }
    if (pairings.length >= 4) {
      break;
    }
  }

  const myItemsCount = cart.filter((item) =>
    isCartItemOwnedByCurrentDiner(item, session, account),
  ).length;

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setConfirmClearOpen(false);
            setConfirmRemoveLineId(null);
          }
          onOpenChange(next);
        }}
      >
      <SheetContent
        side={dir === "rtl" ? "left" : "right"}
        className="data-[side=left]:w-full data-[side=right]:w-full sm:data-[side=left]:max-w-md sm:data-[side=right]:max-w-md"
      >
        <SheetHeader className="gap-2 border-b border-border/60 px-5 pt-5 pb-4">
          {/* Row 1: Title + Count cleanly reserved with pe-12 so X button NEVER overlaps in RTL/LTR */}
          <div className="flex items-baseline gap-2 pe-12">
            <SheetTitle className="min-w-0 truncate text-base font-bold tracking-tight sm:text-lg">
              {session.isJoined
                ? isAr
                  ? `سلة ترابيزة ${session.tableNumber}`
                  : `Table ${session.tableNumber} Bag`
                : isAr
                  ? "سلة الطلبات"
                  : "Your Bag"}
            </SheetTitle>
            {cartItemCount > 0 ? (
              <span className="shrink-0 text-sm font-normal text-muted-foreground tabular-price">
                ({cartItemCount})
              </span>
            ) : null}
          </div>

          {/* Row 2: Compact Metadata Strip + quiet inline Clear action */}
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <SheetDescription className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
              {isMultiDiner ? (
                <AppIcon icon={UserGroupIcon} size={13} className="shrink-0 text-primary" />
              ) : null}
              <span className="truncate">
                {isMultiDiner
                  ? isAr
                    ? `مشتركة: ${session.diners.map((d) => d.name).join("، ")}`
                    : `Shared: ${session.diners.map((d) => d.name).join(", ")}`
                  : session.isJoined
                    ? isAr
                      ? `كود المشاركة: ${session.pin}`
                      : `Table PIN: ${session.pin}`
                    : isAr
                      ? "اختر ترابيزتك عند المتابعة"
                      : "Pick a table at checkout"}
              </span>
            </SheetDescription>

            {myItemsCount > 0 ? (
              <button
                type="button"
                onClick={() => setConfirmClearOpen((prev) => !prev)}
                className="shrink-0 whitespace-nowrap rounded-sm py-0.5 text-xs font-normal text-muted-foreground transition-colors duration-150 hover:text-destructive hover:underline active:scale-[0.97]"
              >
                {session.isJoined ? (isAr ? "مسح أطباقي" : "Clear mine") : isAr ? "مسح الكل" : "Clear all"}
              </button>
            ) : null}
          </div>
        </SheetHeader>

        {/* Inline 2-step Clear Confirmation Bar directly under Header */}
        {confirmClearOpen && myItemsCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-destructive/8 px-5 py-2.5 text-xs">
            <span className="font-bold text-destructive">
              {session.isJoined
                ? isAr
                  ? "مسح أطباقك من سلة الترابيزة؟"
                  : "Clear your items from the bag?"
                : isAr
                  ? "مسح كل الأطباق من السلة؟"
                  : "Clear all items from the bag?"}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="destructive"
                size="xs"
                onClick={() => {
                  clearMyCartItems();
                  setConfirmClearOpen(false);
                }}
                className="rounded-full font-bold"
              >
                {isAr ? "مسح الأطباق" : "Clear items"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-full"
              >
                {isAr ? "تراجع" : "Keep"}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Complimentary Table Perk Progress Bar */}
        {cart.length > 0 && perkStatus.kind !== "hidden" ? (
          <div className="bg-surface-tint px-5 py-3.5">
            <div className="flex items-center gap-2 text-xs font-normal text-foreground">
              <AppIcon
                icon={GiftIcon}
                size={15}
                className={
                  perkStatus.kind !== "progress"
                    ? "text-status-ready"
                    : "text-primary-ink"
                }
              />
              <span>
                {perkBagMessage(perkStatus, perkDishName ?? "", isAr)}
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn(
                  "h-full w-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] rtl:origin-right",
                  perkStatus.kind !== "progress" ? "bg-status-ready" : "bg-primary",
                )}
                style={{ transform: `scaleX(${perkScale})` }}
              />
            </div>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {cart.length === 0 ? (
            <Empty className="min-h-[300px] rounded-[24px] bg-surface-tint/70 p-8">
              <EmptyHeader>
                <EmptyMedia>
                  <EmptySpotIcon variant="bag" />
                </EmptyMedia>
                <EmptyTitle>
                  {isAr ? "السلة فاضية حاليا" : "Your bag is empty"}
                </EmptyTitle>
                <EmptyDescription>
                  {isAr
                    ? "اختر أول طبق من المنيو لبدء طلب الترابيزة."
                    : "Pick a dish from the menu to start your table order."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Link
                  to="/menu"
                  onClick={() => onOpenChange(false)}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "rounded-full font-bold",
                  )}
                >
                  {isAr ? "تصفح المنيو" : "Browse Menu"}
                </Link>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Itemized Cart Lines with Diner Ownership Locks & Share Toggle */}
              <div className="flex flex-col gap-3">
                <CartUnavailableBanner
                  unavailableCount={cartAvailability.unavailableItems.length}
                  ownedUnavailableLineIds={ownedUnavailableLineIds}
                  onRemoveOwned={handleRemoveUnavailable}
                  isAr={isAr}
                />
                
                  {cart.map((item) => {
                    const lineTotal = computeCartItemLinePiasters(item);
                    const isUnavailable =
                      cartAvailability.unavailableLineIds.has(item.lineId);
                    const isMine = isCartItemOwnedByCurrentDiner(
                      item,
                      session,
                      account,
                    );
                    const isConfirmingRemove =
                      confirmRemoveLineId === item.lineId;
                    const ownerDiner = session.diners.find(
                      (d) => d.id === item.ownerDinerId,
                    );
                    const shortOwnerName = formatTableDisplayName(
                      item.ownerName,
                      14,
                    );
                    const ownerLabel = `${shortOwnerName}${
                      isMine ? (isAr ? " · أنت" : " · You") : ""
                    }`;

                    const modifiersText = [
                      isAr
                        ? item.requiredOption.labelAr
                        : item.requiredOption.labelEn,
                      ...item.extras.map((extra) =>
                        isAr ? extra.labelAr : extra.labelEn,
                      ),
                    ].join(", ");

                    return (
                      <div
                        key={item.lineId}
                        
                        
                        
                        
                        
                        className={cn(
                          "flex gap-3 rounded-[24px] p-3 transition-colors duration-150",
                          isUnavailable
                            ? "bg-destructive/[0.06] ring-1 ring-destructive/20"
                            : isMine
                              ? "bg-surface-tint/80"
                              : "bg-secondary/50",
                        )}
                      >
                        <DishImage
                          src={item.image}
                          alt={isAr ? item.nameAr : item.nameEn}
                          grayscale={isUnavailable}
                          outlined={false}
                          className="size-14 shrink-0 rounded-[16px] sm:size-16"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span
                                title={isAr ? item.nameAr : item.nameEn}
                                className={cn(
                                  "min-w-0 truncate text-sm font-bold",
                                  isUnavailable
                                    ? "text-muted-foreground"
                                    : "text-foreground",
                                )}
                              >
                                {isAr ? item.nameAr : item.nameEn}
                              </span>
                              {isUnavailable ? (
                                <span className="shrink-0 rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-bold text-destructive">
                                  {isAr ? "نفدت الكمية" : "Sold Out"}
                                </span>
                              ) : null}
                            </div>
                            {isMultiDiner ? (
                              <span
                                title={ownerLabel}
                                className={cn(
                                  "inline-flex w-fit max-w-full items-center gap-1.5 text-xs font-bold",
                                  isMine
                                    ? "text-primary-ink"
                                    : "text-muted-foreground",
                                )}
                              >
                                <AvatarDot
                                  avatarId={ownerDiner?.avatarId ?? item.ownerAvatarId}
                                  name={item.ownerName}
                                  mode={ownerDiner?.avatarStyle ?? (isMine ? account?.avatarStyle : undefined)}
                                  imageUrl={ownerDiner?.avatarImageUrl ?? (isMine ? account?.avatarImageUrl : undefined)}
                                  size="xs"
                                  className="size-3.5 shrink-0"
                                />
                                <span className="min-w-0 truncate">{shortOwnerName}</span>
                                {isMine ? (
                                  <span className="shrink-0 font-normal opacity-85">
                                    {isAr ? "· أنت" : "· You"}
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </div>

                          <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                            {modifiersText}
                          </p>

                          {item.note ? (
                            <p className="[overflow-wrap:anywhere] text-xs text-primary-ink italic">
                              &ldquo;{item.note}&rdquo;
                            </p>
                          ) : null}

                          <div className="mt-1.5 flex items-center justify-between gap-2 pt-0.5">
                            {isMine ? (
                              isUnavailable ? (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="xs"
                                  onClick={() => removeCartLine(item.lineId)}
                                  className="rounded-full font-bold"
                                >
                                  <AppIcon icon={Delete02Icon} size={12} data-icon="inline-start" />
                                  <span>{isAr ? "حذف" : "Remove"}</span>
                                </Button>
                              ) : isConfirmingRemove ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="xs"
                                    onClick={() => {
                                      removeCartLine(item.lineId);
                                      setConfirmRemoveLineId(null);
                                    }}
                                    className="rounded-full font-bold"
                                  >
                                    {isAr ? "تأكيد الحذف" : "Remove"}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => setConfirmRemoveLineId(null)}
                                    className="rounded-full"
                                  >
                                    {isAr ? "تراجع" : "Keep"}
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <div className="inline-flex items-center gap-1 rounded-full bg-raised p-0.5">
                                    <button
                                      type="button"
                                      aria-label={isAr ? "تقليل" : "Decrease"}
                                      onClick={() => {
                                        if (item.quantity === 1) {
                                          setConfirmRemoveLineId(item.lineId);
                                        } else {
                                          updateCartQty(item.lineId, -1);
                                        }
                                      }}
                                      className="flex size-7 items-center justify-center rounded-full text-foreground transition-colors duration-150 hover:bg-secondary active:scale-[0.96]"
                                    >
                                      <AppIcon icon={MinusSignIcon} size={12} />
                                    </button>
                                    <span className="min-w-5 text-center text-xs font-bold tabular-price">
                                      {item.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={item.quantity >= 20}
                                      aria-label={isAr ? "زيادة" : "Increase"}
                                      onClick={() => updateCartQty(item.lineId, 1)}
                                      className="flex size-7 items-center justify-center rounded-full text-foreground transition-colors duration-150 hover:bg-secondary active:scale-[0.96] disabled:opacity-40"
                                    >
                                      <AppIcon icon={Add01Icon} size={12} />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={isAr ? "حذف الطبق" : "Remove dish"}
                                    onClick={() => setConfirmRemoveLineId(item.lineId)}
                                    className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive active:scale-[0.96]"
                                  >
                                    <AppIcon icon={Delete02Icon} size={13} />
                                  </button>
                                </div>
                              )
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  title={item.ownerName}
                                  className="inline-flex min-h-6 max-w-[144px] items-center gap-1 text-xs font-normal text-muted-foreground"
                                >
                                  <AppIcon icon={LockIcon} size={12} className="shrink-0" />
                                  <span className="truncate">
                                    {item.quantity}× {formatTableDisplayName(item.ownerName, 14)}
                                  </span>
                                </span>
                                {!isUnavailable ? (
                                  <AddForMeButton
                                    compact
                                    isAr={isAr}
                                    dishName={isAr ? item.nameAr : item.nameEn}
                                    onConfirm={() => {
                                      if (duplicateCartLineForMe(item.lineId)) {
                                        toast.add({
                                          type: "success",
                                          title: isAr ? `أضفنا "${item.nameAr}" باسمك` : `Added "${item.nameEn}" for you`,
                                        });
                                      }
                                    }}
                                  />
                                ) : backendMode !== "local" ? (
                                  <BagLineRemoval item={item} isMine={false} isAr={isAr} />
                                ) : null}
                              </div>
                            )}

                            <bdi
                              dir="ltr"
                              className={cn(
                                "shrink-0 whitespace-nowrap text-xs font-bold tabular-price sm:text-sm",
                                isUnavailable
                                  ? "text-muted-foreground line-through"
                                  : "text-foreground",
                              )}
                            >
                              {formatEgp(lineTotal, locale)}
                            </bdi>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                

                {perkUnlocked ? (
                  <div className="flex items-center justify-between gap-3 rounded-[24px] bg-status-ready-bg/70 px-3.5 py-3 text-xs">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-status-ready/15 text-status-ready">
                        <AppIcon icon={GiftIcon} size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-foreground">
                          {perkStatus.kind === "earned" && perkStatus.quantity > 1 ? `${perkStatus.quantity}× ${perkDishName}` : perkDishName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {isAr
                            ? "هدية للترابيزة، بتتضاف للطلب ده أول ما يتدفع"
                            : "Free for the table, added to this order once it's paid"}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-status-ready tabular-price">
                      {isAr ? "هدية" : "Free"}
                    </span>
                  </div>
                ) : null}
              </div>

              <CartPairingsRail
                pairings={pairings}
                locale={locale}
                isAr={isAr}
                onQuickAdd={addQuickDish}
                onCustomize={setPairingToCustomize}
              />
            </div>
          )}
        </div>

        {cart.length > 0 ? (
          <SheetFooter className="border-t border-border/60 bg-surface-tint/80 px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
            <div className="flex flex-col gap-1.5 pb-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-normal text-muted-foreground">
                  {session.isJoined
                    ? isAr
                      ? "إجمالي الترابيزة"
                      : "Table Total"
                    : isAr
                      ? "الإجمالي"
                      : "Bag Total"}
                </span>
                <div className="flex items-baseline gap-1 text-xl font-bold text-foreground">
                  <bdi dir="ltr" className="tabular-price">
                    {(payableTotalPiasters / 100).toLocaleString("en-EG")}
                  </bdi>
                  <span className="text-xs font-bold text-muted-foreground">
                    {isAr ? "ج.م" : "EGP"}
                  </span>
                </div>
              </div>
              {session.isJoined && dinerCount > 1 ? (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {isAr
                      ? `بالتساوي على ${dinerCount} أفراد`
                      : `Equal split (${dinerCount} diners)`}
                  </span>
                  <bdi
                    dir="ltr"
                    className="font-bold text-foreground tabular-price"
                  >
                    {formatEgp(equalShare, locale)} / {isAr ? "فرد" : "person"}
                  </bdi>
                </div>
              ) : null}
            </div>

            {blockedByUnavailable ? (
              <Button
                type="button"
                size="lg"
                disabled
                className="h-11 w-full justify-center rounded-full font-bold"
              >
                {isAr
                  ? "أزل الأصناف غير المتاحة للمتابعة"
                  : "Remove unavailable items to continue"}
              </Button>
            ) : (
              <Link
                to="/table"
                onClick={() => onOpenChange(false)}
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-11 w-full justify-center rounded-full font-bold active:scale-[0.98]",
                )}
              >
                <span>
                  {session.isJoined
                    ? isAr
                      ? "مراجعة الفاتورة والدفع"
                      : "Review Check & Pay"
                    : isAr
                      ? "اختيار الترابيزة والدفع"
                      : "Pick a Table & Pay"}
                </span>
                <AppIcon
                  icon={ArrowRight02Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
            )}
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>

      <DishCustomizerDrawer
        dish={pairingToCustomize}
        open={pairingToCustomize !== null}
        onOpenChange={(next) => {
          if (!next) {
            setPairingToCustomize(null);
          }
        }}
      />
    </>
  );
}
