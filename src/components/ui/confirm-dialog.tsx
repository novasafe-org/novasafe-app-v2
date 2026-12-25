import { Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent className="max-w-md rounded-2xl border-hairline bg-surface p-5 shadow-float">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base font-semibold text-ink">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed text-ink-muted">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={busy}
            className="h-9 rounded-lg border-hairline bg-surface text-sm text-ink-muted hover:bg-muted"
          >
            {cancelLabel}
          </AlertDialogCancel>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={
              destructive
                ? "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-destructive px-3 text-sm font-medium text-destructive-foreground disabled:opacity-60"
                : "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground disabled:opacity-60"
            }
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {confirmLabel}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
