/** Unified desktop account & role-gated staff workspace switcher pill plus mobile staff links. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowDown01Icon,
  ArrowRight02Icon,
  UserCircleIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  getAllowedWorkspacesForRole,
  STAFF_ROLE_META,
} from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";


export function DesktopAccountStaffPill({
  isHomeHeroNav,
  accountReturnRedirect,
  onOpenChange,
}: {
  readonly isHomeHeroNav: boolean;
  readonly accountReturnRedirect?: string;
  readonly onOpenChange?: (open: boolean) => void;
}) {
  const { locale } = useAppAppearance();
  const { account } = useKraveStore();
  const [open, setOpen] = useState(false);
  const isAr = locale === "ar";

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  const firstName =
    account?.firstName?.trim().split(/\s+/)[0] ||
    account?.name.trim().split(/\s+/)[0] ||
    "";

  const pillSurfaceClass = isHomeHeroNav
    ? "bg-black/35 text-white backdrop-blur-md [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/50"
    : "bg-surface-tint text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary";

  const isStaff = Boolean(account && account.role && account.role !== "customer");

  if (!account || !isStaff) {
    return (
      <Link
        to="/account"
        search={
          accountReturnRedirect
            ? { redirect: accountReturnRedirect }
            : undefined
        }
        title={account ? account.name : isAr ? "حسابي" : "Account"}
        aria-label={
          account ? `${account.name} account` : isAr ? "حسابي" : "Account"
        }
        className={cn(
          "hidden h-8 items-center gap-1.5 rounded-full outline-none transition-[scale,background-color,color,box-shadow] duration-200 ease-[var(--ease-out)] focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-[0.97] motion-reduce:active:scale-100 lg:inline-flex",
          pillSurfaceClass,
          account ? "ps-0 pe-2.5" : "size-8 justify-center",
        )}
      >
        {account ? (
          <>
            <AvatarDot
              avatarId={account.avatarId}
              name={account.name}
              firstName={account.firstName}
              lastName={account.lastName}
              mode={account.avatarStyle ?? "face"}
              imageUrl={account.avatarImageUrl}
              size="sm"
              ringless
            />
            {firstName ? (
              <span
                title={account.name}
                className={cn(
                  "max-w-20 truncate text-xs font-bold",
                  isHomeHeroNav ? "text-white" : "text-foreground",
                )}
              >
                {firstName.slice(0, 12)}
              </span>
            ) : null}
          </>
        ) : (
          <AppIcon icon={UserCircleIcon} size={17} />
        )}
      </Link>
    );
  }

  const workspaces = getAllowedWorkspacesForRole(account.role);
  const roleMeta = STAFF_ROLE_META[account.role];

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={`${account.name} · ${isAr ? roleMeta.labelAr : roleMeta.labelEn}`}
            aria-label={
              isAr
                ? `${account.name} — الحساب ومساحات عمل الطاقم`
                : `${account.name} — Account and staff workspaces`
            }
            className={cn(
              "hidden h-8 items-center gap-1.5 rounded-full ps-0 pe-2.5 text-xs font-bold whitespace-nowrap outline-none transition-[scale,background-color,color,box-shadow] duration-200 ease-[var(--ease-out)] focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-[0.97] motion-reduce:active:scale-100 lg:inline-flex",
              pillSurfaceClass,
            )}
          />
        }
      >
        <span className="relative inline-flex shrink-0">
          <AvatarDot
            avatarId={account.avatarId}
            name={account.name}
            firstName={account.firstName}
            lastName={account.lastName}
            mode={account.avatarStyle ?? "face"}
            imageUrl={account.avatarImageUrl}
            size="sm"
            ringless
          />
          <span
            aria-hidden="true"
            className="absolute -end-0.5 bottom-0 size-2 rounded-full bg-primary ring-2 ring-background"
          />
        </span>
        {firstName ? (
          <span className="max-w-20 truncate">{firstName.slice(0, 12)}</span>
        ) : null}
        <AppIcon
          icon={ArrowDown01Icon}
          size={13}
          className={cn(
            "opacity-80 transition-[rotate] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none",
            open ? "rotate-180" : "rotate-0",
          )}
        />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-56 rounded-2xl border border-border bg-card p-1.5 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <KraveMark variant="badge" className="size-4.5 shrink-0 rounded-md" />
            <span className="truncate text-xs font-bold text-foreground">
              {account.name}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-bold text-primary-ink">
            {isAr ? roleMeta.labelAr : roleMeta.labelEn}
          </span>
        </div>

        <div className="flex flex-col gap-0.5 border-t border-border/70 pt-1.5">
          <span className="px-2.5 py-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
            {isAr ? "مساحات عمل الطاقم" : "Staff Workspaces"}
          </span>
          {workspaces.map((ws) => (
            <Link
              key={ws.to}
              to={ws.to}
              onClick={() => handleOpenChange(false)}
              className="flex items-center justify-between gap-2 rounded-full px-2.5 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
            >
              <span>{isAr ? ws.labelAr : ws.labelEn}</span>
              <AppIcon
                icon={ArrowRight02Icon}
                size={13}
                mirrorInRtl
                className="text-muted-foreground"
              />
            </Link>
          ))}
        </div>

        <div className="mt-1.5 border-t border-border/70 pt-1.5">
          <Link
            to="/account"
            onClick={() => handleOpenChange(false)}
            className="flex items-center justify-between gap-2 rounded-full px-2.5 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <span className="inline-flex items-center gap-2">
              <AppIcon icon={UserCircleIcon} size={14} />
              <span>{isAr ? "حسابي والإعدادات" : "My Account"}</span>
            </span>
            <AppIcon icon={ArrowRight02Icon} size={13} mirrorInRtl />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}


export function MobileStaffLinks({
  onNavigate,
}: {
  readonly onNavigate: () => void;
}) {
  const { locale } = useAppAppearance();
  const { account } = useKraveStore();
  const isAr = locale === "ar";

  if (!account || account.role === "customer") {
    return null;
  }

  const workspaces = getAllowedWorkspacesForRole(account.role);

  return (
    <div className="flex flex-col gap-2 border-t border-border py-3.5">
      <span className="text-[11px] font-bold tracking-wider text-primary-ink uppercase">
        {isAr ? "بوابة فريق العمل" : "Staff Workspaces"}
      </span>
      
      <div className="flex gap-1.5">
        {workspaces.map((ws) => (
          <Link
            key={ws.to}
            to={ws.to}
            onClick={onNavigate}
            className="inline-flex min-w-0 flex-1 items-center justify-center rounded-full bg-primary/12 px-2 py-1.5 text-[11px] font-bold text-primary-ink transition-colors hover:bg-primary/20"
          >
            <span className="truncate">{isAr ? ws.labelAr : ws.labelEn}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
