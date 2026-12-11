/** Reusable destructive/sensitive action confirmation modal for staff consoles. */
import type { ReactNode } from "react";
import { Alert02Icon, AppIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface ConfirmDetailRow {
  readonly label: string;
  readonly value: ReactNode;
}

export interface ConfirmActionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly tone?: "destructive" | "warning" | "default";
  readonly details?: ReadonlyArray<ConfirmDetailRow>;
  readonly warningNote?: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly busy?: boolean;
  readonly onConfirm: () => void | Promise<void>;
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  tone = "destructive",
  details,
  warningNote,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
}: ConfirmActionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent showCloseButton={!busy} className="max-w-md rounded-3xl p-6">
        <DialogHeader className="gap-2">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-2xl",
                tone === "destructive"
                  ? "bg-destructive/12 text-destructive"
                  : tone === "warning"
                    ? "bg-primary/10 text-primary-ink dark:text-primary"
                    : "bg-primary/12 text-primary-ink",
              )}
            >
              <AppIcon icon={Alert02Icon} size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DialogTitle className="text-base font-bold tracking-tight text-foreground">
                {title}
              </DialogTitle>
              {description ? (
                <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
                  {description}
                </DialogDescription>
              ) : null}
            </div>
          </div>
        </DialogHeader>

        {details && details.length > 0 ? (
          <dl className="flex flex-col gap-2 rounded-2xl border border-border/80 bg-surface-tint px-4 py-3 text-xs">
            {details.map((row) => (
              <div
                key={row.label}
                className="flex items-start justify-between gap-3"
              >
                <dt className="shrink-0 font-normal text-muted-foreground">
                  {row.label}
                </dt>
                <dd className="min-w-0 text-end font-bold text-foreground">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {warningNote ? (
          <div
            role="alert"
            className={cn(
              "rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed font-normal",
              tone === "destructive"
                ? "border-destructive/30 bg-destructive/8 text-destructive"
                : "border-primary/35 bg-primary/10 text-primary-ink dark:text-primary",
            )}
          >
            {warningNote}
          </div>
        ) : null}

        <DialogFooter className="mt-1 flex-row justify-end gap-2">
          <DialogClose
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                className="h-9 rounded-full px-4 text-xs font-bold"
              />
            }
          >
            {cancelLabel}
          </DialogClose>
          <Button
            type="button"
            size="sm"
            variant={tone === "destructive" ? "destructive" : "default"}
            disabled={busy}
            onClick={() => void onConfirm()}
            className="h-9 rounded-full px-4 text-xs font-bold"
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
