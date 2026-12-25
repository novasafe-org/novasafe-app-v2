import { Folder } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ClientFolder } from "@/lib/documents/server-actions";
import { cn } from "@/lib/utils";

export function FolderPickerDialog({
  open,
  title,
  description,
  folders,
  busy = false,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  title: string;
  description?: string;
  folders: ClientFolder[];
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (folderId: string | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md rounded-2xl border-hairline bg-surface p-5 shadow-float sm:rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-ink">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-sm text-ink-muted">{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPick(null)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-ink hover:bg-muted/70 disabled:opacity-50"
            >
              <Folder className="size-4 text-ink-muted" strokeWidth={1.75} />
              All Documents / Unfiled
            </button>
          </li>
          {folders.map((folder) => (
            <li key={folder.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(folder.id)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-ink hover:bg-muted/70 disabled:opacity-50",
                )}
              >
                <Folder className="size-4 text-amber-600" strokeWidth={1.5} fill="currentColor" />
                <span className="truncate">{folder.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
