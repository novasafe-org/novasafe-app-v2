import { ChevronDown, ChevronUp, Files, Folder, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useDocumentsWorkspaceQuery } from "@/components/docs/DocumentsPage";
import {
  createDocumentFolderAction,
  deleteDocumentFolderAction,
  renameDocumentFolderAction,
  toActionMessage,
} from "@/lib/documents/server-actions";
import { DOCUMENTS_QUERY_KEY, FOLDER_PREVIEW_LIMIT } from "@/lib/documents/query-keys";
import { useDocumentsUi } from "@/lib/documents-ui-store";
import { cn } from "@/lib/utils";

/**
 * Documents secondary sidebar — All Documents + folders (show more after 4).
 */
export function DocumentsWorkspaceSidebar() {
  const queryClient = useQueryClient();
  const workspace = useDocumentsWorkspaceQuery();
  const folderId = useDocumentsUi((s) => s.folderId);
  const setFolderId = useDocumentsUi((s) => s.setFolderId);
  const foldersExpanded = useDocumentsUi((s) => s.foldersExpanded);
  const setFoldersExpanded = useDocumentsUi((s) => s.setFoldersExpanded);

  const folders = workspace.data?.folders ?? [];
  const documents = workspace.data?.documents ?? [];
  const counts = documents.reduce<Record<string, number>>((acc, d) => {
    if (!d.folderId) return acc;
    acc[d.folderId] = (acc[d.folderId] ?? 0) + 1;
    return acc;
  }, {});

  const visible = foldersExpanded ? folders : folders.slice(0, FOLDER_PREVIEW_LIMIT);
  const canToggle = folders.length > FOLDER_PREVIEW_LIMIT;

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });

  const createMutation = useMutation({
    mutationFn: (name: string) => createDocumentFolderAction({ data: { name } }),
    onSuccess: () => {
      invalidate();
      toast.success("Folder created");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not create folder")),
  });

  const renameMutation = useMutation({
    mutationFn: (data: { id: string; name: string }) =>
      renameDocumentFolderAction({ data }),
    onSuccess: () => {
      invalidate();
      toast.success("Folder renamed");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not rename folder")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDocumentFolderAction({ data: { id } }),
    onSuccess: (_, id) => {
      if (folderId === id) setFolderId(null);
      invalidate();
      toast.success("Folder deleted");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not delete folder")),
  });

  return (
    <div className="flex h-full min-h-0 flex-col px-2.5 pb-3 pt-2">
      <div className="mb-2.5 flex items-center justify-between px-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
          Folders
        </div>
        <button
          type="button"
          aria-label="Create folder"
          title="Create folder"
          className="inline-flex size-7 items-center justify-center rounded-lg text-brand transition-colors hover:bg-accent"
          onClick={() => {
            const name = window.prompt("Folder name")?.trim();
            if (!name) return;
            createMutation.mutate(name);
          }}
        >
          <FolderPlus className="size-3.5" strokeWidth={1.75} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setFolderId(null)}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors",
            folderId === null ? "bg-accent text-brand-ink" : "text-ink-muted hover:bg-muted/70",
          )}
        >
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg",
              folderId === null ? "bg-brand/15 text-brand" : "bg-muted text-ink-muted",
            )}
          >
            <Files className="size-4" strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">All Documents</span>
          <span className="text-[11px] tabular-nums text-ink-faint">{documents.length}</span>
        </button>

        {workspace.isLoading && (
          <div className="space-y-2 px-1 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        )}

        {visible.map((f) => (
          <div key={f.id} className="group relative">
            <button
              type="button"
              onClick={() => setFolderId(f.id)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors",
                folderId === f.id ? "bg-accent text-brand-ink" : "text-ink-muted hover:bg-muted/70",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600">
                <Folder className="size-4" strokeWidth={1.5} fill="currentColor" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{f.name}</span>
              <span className="text-[11px] tabular-nums text-ink-faint group-hover:opacity-0">
                {counts[f.id] ?? 0}
              </span>
            </button>
            <div className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 gap-0.5 group-hover:flex">
              <button
                type="button"
                aria-label={`Rename ${f.name}`}
                className="inline-flex size-6 items-center justify-center rounded-md bg-surface text-ink-muted shadow-sm hover:text-ink"
                onClick={(e) => {
                  e.stopPropagation();
                  const name = window.prompt("Rename folder", f.name)?.trim();
                  if (!name || name === f.name) return;
                  renameMutation.mutate({ id: f.id, name });
                }}
              >
                <Pencil className="size-3" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label={`Delete ${f.name}`}
                className="inline-flex size-6 items-center justify-center rounded-md bg-surface text-destructive shadow-sm hover:bg-destructive/10"
                onClick={(e) => {
                  e.stopPropagation();
                  if (
                    !window.confirm(
                      `Delete folder "${f.name}"? Documents in this folder are removed with the folder (backend soft-delete).`,
                    )
                  ) {
                    return;
                  }
                  deleteMutation.mutate(f.id);
                }}
              >
                <Trash2 className="size-3" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ))}

        {canToggle && (
          <button
            type="button"
            onClick={() => setFoldersExpanded(!foldersExpanded)}
            className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold text-brand transition-colors hover:bg-muted/60"
          >
            {foldersExpanded ? (
              <>
                Show less <ChevronUp className="size-3.5" />
              </>
            ) : (
              <>
                Show more <ChevronDown className="size-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
