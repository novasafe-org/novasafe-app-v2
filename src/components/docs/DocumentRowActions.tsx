import { useEffect, useRef, useState } from "react";
import { Download, FolderInput, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";

export type DocumentActionId = "rename" | "share" | "download" | "move" | "delete";

const ACTION_ORDER: DocumentActionId[] = ["rename", "share", "download", "move", "delete"];

const ACTION_META: Record<
  DocumentActionId,
  { label: string; icon: typeof Pencil; danger?: boolean }
> = {
  rename: { label: "Rename", icon: Pencil },
  share: { label: "Share", icon: Share2 },
  download: { label: "Download", icon: Download },
  move: { label: "Move", icon: FolderInput },
  delete: { label: "Delete", icon: Trash2, danger: true },
};

const ICON_SLOT = 32;
const MENU_SLOT = 32;
const GAP = 2;

function visibleCountForWidth(width: number): number {
  if (width <= 0) return 0;
  const allInline = ACTION_ORDER.length * (ICON_SLOT + GAP);
  if (width >= allInline) return ACTION_ORDER.length;
  const withMenu = width - MENU_SLOT;
  return Math.max(0, Math.floor(withMenu / (ICON_SLOT + GAP)));
}

export function DocumentRowActions({
  disabled,
  onAction,
}: {
  disabled?: boolean;
  onAction: (action: DocumentActionId) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(220);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sync = () => setWidth(host.clientWidth);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const visible = visibleCountForWidth(width);
  const inline = ACTION_ORDER.slice(0, visible);
  const overflow = ACTION_ORDER.slice(visible);
  const showMenu = overflow.length > 0;

  return (
    <div
      ref={hostRef}
      className="relative flex min-w-[32px] items-center justify-end gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      {inline.map((id) => {
        const meta = ACTION_META[id];
        const Icon = meta.icon;
        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            title={meta.label}
            aria-label={meta.label}
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-muted hover:text-ink disabled:opacity-40",
              meta.danger && "hover:bg-destructive/10 hover:text-destructive",
            )}
            onClick={() => onAction(id)}
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </button>
        );
      })}
      {showMenu ? (
        <div className="relative">
          <button
            type="button"
            disabled={disabled}
            aria-label="More actions"
            aria-expanded={open}
            className="inline-flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-muted disabled:opacity-40"
            onClick={() => setOpen((v) => !v)}
          >
            <MoreHorizontal className="size-4" strokeWidth={1.75} />
          </button>
          {open ? (
            <>
              <button
                type="button"
                className="fixed inset-0 z-10 cursor-default"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
              />
              <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-hairline bg-surface py-1 shadow-lg">
                {overflow.map((id) => {
                  const meta = ACTION_META[id];
                  const Icon = meta.icon;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={cn(
                        "flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted",
                        meta.danger ? "text-destructive" : "text-ink",
                      )}
                      onClick={() => {
                        setOpen(false);
                        onAction(id);
                      }}
                    >
                      <Icon className="size-3.5" strokeWidth={1.75} />
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
