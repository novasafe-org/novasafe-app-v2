import { Files } from "lucide-react";

/**
 * Documents list sidebar slot (folder tree / recents hook-up point).
 * Replace body with real folder APIs when documents backend is wired.
 */
export function DocumentsWorkspaceSidebar() {
  return (
    <div className="px-2 pb-3 pt-3">
      <button
        type="button"
        className="mb-3 flex w-full items-center gap-2.5 rounded-xl bg-accent px-2.5 py-2.5 text-left"
      >
        <Files className="size-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">All documents</span>
      </button>
      <p className="px-2.5 text-xs leading-relaxed text-ink-faint">
        Folder navigation for Documents loads here. Main pane shows the document workspace.
      </p>
    </div>
  );
}