import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const NAME_MAX = 120;
const INVALID_NAME = /[\\/:*?"<>|]/;

export function validateNameInput(value: string, current?: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Enter a name.";
  if (trimmed.length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
  if (INVALID_NAME.test(trimmed)) return "That name contains characters that are not allowed.";
  if (current && trimmed === current.trim()) return "Enter a different name.";
  return null;
}

export function NameDialog({
  open,
  title,
  description,
  label = "Name",
  initialValue = "",
  confirmLabel = "Save",
  currentValue,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: string;
  label?: string;
  initialValue?: string;
  confirmLabel?: string;
  currentValue?: string;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (value: string) => void | Promise<void>;
}) {
  const inputId = useId();
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initialValue);
    setError(null);
  }, [open, initialValue]);

  const submit = async () => {
    const nextError = validateNameInput(value, currentValue);
    if (nextError) {
      setError(nextError);
      return;
    }
    try {
      await onConfirm(value.trim());
    } catch (err) {
      setError(
        err instanceof Error && err.message.trim() ? err.message : "Could not save. Try again.",
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md rounded-2xl border-hairline bg-surface p-5 shadow-float sm:rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-ink">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-sm text-ink-muted">{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-medium text-brand">
            {label}
          </label>
          <input
            id={inputId}
            autoFocus
            value={value}
            disabled={busy}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
            className={cn(
              "h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-sm text-ink outline-none",
              "focus:border-transparent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--brand)_22%,transparent)]",
              "disabled:opacity-60",
            )}
          />
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-lg px-3 text-sm text-ink-muted hover:bg-muted disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="inline-flex h-9 min-w-20 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {busy ? "Saving…" : confirmLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
