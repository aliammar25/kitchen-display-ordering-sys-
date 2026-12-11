/** Shared top navigation bar for Cashier and Admin operational workspaces. */
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  ArrowDown01Icon,
  ArrowLeft02Icon,
  CheckmarkCircle02Icon,
  Globe02Icon,
  Logout01Icon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SignOutConfirmDialog } from "@/features/auth/SignOutConfirmDialog";
import {
  getAllowedWorkspacesForRole,
  STAFF_ROLE_META,
} from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

interface StaffWorkspaceHeaderProps {
  readonly currentPath: "/admin" | "/cashier" | "/kds" | "/floor";
  readonly titleEn: string;
  readonly titleAr: string;
  readonly subtitleEn?: string;
  readonly subtitleAr?: string;
}

export function StaffWorkspaceHeader({
  currentPath,
  titleEn,
  titleAr,
  subtitleEn,
  subtitleAr,
}: StaffWorkspaceHeaderProps) {
  const { locale, setLocale } = useAppAppearance();
  const { account, signOut } = useKraveStore();
  const navigate = useNavigate();
  const [confirmEndShift, setConfirmEndShift] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const isAr = locale === "ar";

  const role = account?.role ?? "customer";
  const roleMeta = STAFF_ROLE_META[role];
  const allowedWorkspaces = getAllowedWorkspacesForRole(role);
  const activeWorkspace = allowedWorkspaces.find(
    (ws) => ws.to === currentPath,
  );
  const activeWorkspaceLabel = activeWorkspace
    ? isAr
      ? activeWorkspace.labelAr
      : activeWorkspace.shortEn
    : isAr
      ? "الطاقم"
      : "Staff";

  return (
    <header className="sticky top-0 z-30 bg-glass shadow-xs backdrop-blur-xl">
      
      <div className="mx-auto grid max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        {/* Brand + Workspace Title */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/menu"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-tint text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title={isAr ? "العودة لصالة الضيوف" : "Back to Guest Menu"}
            aria-label={isAr ? "العودة لصالة الضيوف" : "Back to Guest Menu"}
          >
            <AppIcon icon={ArrowLeft02Icon} size={16} mirrorInRtl />
          </Link>
          <KraveMark
            variant="badge"
            className="hidden size-8 shrink-0 rounded-lg sm:flex"
          />
          <div className="min-w-0">
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="truncate text-base font-bold tracking-tight text-foreground sm:text-lg">
                {isAr ? titleAr : titleEn}
              </h1>
              
              <span
                className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted-foreground"
                title={isAr ? roleMeta.labelAr : roleMeta.labelEn}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    role === "cashier" ? "bg-status-ready" : "bg-primary",
                  )}
                />
                <span className="hidden sm:inline">
                  {isAr ? roleMeta.labelAr : roleMeta.labelEn}
                </span>
                <span className="sr-only sm:hidden">
                  {isAr ? roleMeta.labelAr : roleMeta.labelEn}
                </span>
              </span>
            </div>
            {subtitleEn || subtitleAr ? (
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                {isAr ? subtitleAr : subtitleEn}
              </p>
            ) : null}
          </div>
        </div>

        
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {allowedWorkspaces.length > 1 ? (
            <nav
              aria-label={isAr ? "تنقل الطاقم" : "Staff workspaces"}
              className="hidden items-center gap-0.5 rounded-full bg-surface-tint p-1 sm:flex sm:gap-1"
            >
              {allowedWorkspaces.map((ws) => {
                const active = ws.to === currentPath;
                return (
                  <Link
                    key={ws.to}
                    to={ws.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors sm:px-3.5 sm:text-xs",
                      active
                        ? "bg-foreground text-background shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {isAr ? ws.labelAr : ws.labelEn}
                  </Link>
                );
              })}
            </nav>
          ) : null}

          {/* Phone: one chip that carries the whole action group */}
          <Popover
            open={mobileActionsOpen}
            onOpenChange={setMobileActionsOpen}
          >
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={isAr ? "إجراءات الطاقم" : "Staff actions"}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-tint px-2.5 text-[11px] font-bold text-foreground transition-colors hover:bg-secondary sm:hidden"
                />
              }
            >
              <span className="max-w-[3.25rem] truncate">
                {activeWorkspaceLabel}
              </span>
              <AppIcon icon={ArrowDown01Icon} size={13} />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={6}
              className="w-52 rounded-2xl border border-border bg-card p-1.5 shadow-xl"
            >
              {allowedWorkspaces.map((ws) => {
                const active = ws.to === currentPath;
                return (
                  <Link
                    key={ws.to}
                    to={ws.to}
                    onClick={() => setMobileActionsOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-full px-2.5 py-2 text-xs font-bold transition-colors",
                      active
                        ? "bg-foreground text-background"
                        : "text-foreground hover:bg-secondary",
                    )}
                  >
                    <span className="truncate">
                      {isAr ? ws.labelAr : ws.labelEn}
                    </span>
                    {active ? (
                      <AppIcon icon={CheckmarkCircle02Icon} size={13} />
                    ) : null}
                  </Link>
                );
              })}
              <div className="my-1 h-px bg-border/70" />
              <button
                type="button"
                onClick={() => {
                  setMobileActionsOpen(false);
                  setLocale(isAr ? "en" : "ar");
                }}
                className="flex w-full items-center gap-2 rounded-full px-2.5 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
              >
                <AppIcon icon={Globe02Icon} size={14} />
                <span>{isAr ? "التبديل إلى الإنجليزية" : "Switch to Arabic"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileActionsOpen(false);
                  setConfirmEndShift(true);
                }}
                className="flex w-full items-center gap-2 rounded-full px-2.5 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <AppIcon icon={Logout01Icon} size={14} />
                <span>{isAr ? "إنهاء الشيفت" : "End Shift"}</span>
              </button>
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setLocale(isAr ? "en" : "ar")}
            aria-label={isAr ? "التبديل إلى الإنجليزية" : "Switch to Arabic"}
            className="h-8 max-sm:hidden rounded-full bg-surface-tint px-3 text-xs font-bold text-foreground hover:bg-secondary"
          >
            <AppIcon icon={Globe02Icon} size={14} data-icon="inline-start" />
            <span>{isAr ? "EN" : "عربي"}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmEndShift(true)}
            aria-label={isAr ? "إنهاء الشيفت" : "End Shift"}
            className="h-8 max-sm:hidden rounded-full px-3 text-xs font-bold text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <AppIcon icon={Logout01Icon} size={14} data-icon="inline-start" />
            <span>{isAr ? "إنهاء الشيفت" : "End Shift"}</span>
          </Button>
        </div>
      </div>

      <SignOutConfirmDialog
        open={confirmEndShift}
        onOpenChange={setConfirmEndShift}
        variant="shift"
        onConfirm={() => {
          void navigate({ to: "/staff", search: {}, replace: true }).finally(
            () => signOut(),
          );
        }}
      />
    </header>
  );
}
