import {
  ChevronDown,
  ChevronUp,
  Files,
  Folder,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";

import { useDocumentsWorkspaceQuery } from "@/components/docs/DocumentsPage";
import { useWorkspaceSidebarCollapsed } from "@/components/workspace/workspace-sidebar-context";
import { NameDialog } from "@/components/ui/name-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  createDocumentFolderAction,
  deleteDocumentFolderAction,
  renameDocumentFolderAction,
  toActionMessage,
} from "@/lib/documents/server-actions";
import { DOCUMENTS_QUERY_KEY, FOLDER_PREVIEW_LIMIT } from "@/lib/documents/query-keys";
import { useDocumentsUi } from "@/lib/documents-ui-store";
import { sidebarStripRowClass } from "@/lib/sidebar-layout";
import { cn } from "@/lib/utils";

/**
 * Documents secondary sidebar — All Documents + folders (show more after 4).
 * Collapsed strip matches the vault secondary sidebar.
 */
export function DocumentsWorkspaceSidebar() {
  const queryClient = useQueryClient();
  const workspace = useDocumentsWorkspaceQuery();
  const folderId = useDocumentsUi((s) => s.folderId);
  const setFolderId = useDocumentsUi((s) => s.setFolderId);
  const foldersExpanded = useDocumentsUi((s) => s.foldersExpanded);
  const setFoldersExpanded = useDocumentsUi((s) => s.setFoldersExpanded);
  const sidebarCollapsed = useWorkspaceSidebarCollapsed();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const folders = workspace.data?.folders ?? [];
  const documents = workspace.data?.documents ?? [];
  const counts = documents.reduce<Record<string, number>>((acc, d) => {
    if (!d.folderId) return acc;
    acc[d.folderId] = (acc[d.folderId] ?? 0) + 1;
    return acc;
  }, {});

  const previewFolders = folders.slice(0, FOLDER_PREVIEW_LIMIT);
  const overflowFolders = folders.slice(FOLDER_PREVIEW_LIMIT);
  const hasOverflow = overflowFolders.length > 0;
  const visible = sidebarCollapsed ? folders : foldersExpanded ? folders : previewFolders;

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });

  const createMutation = useMutation({
    mutationFn: (name: string) => createDocumentFolderAction({ data: { name } }),
    onSuccess: () => {
      invalidate();
      toast.success("Folder created");
      setCreateOpen(false);
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not create folder")),
  });

  const renameMutation = useMutation({
    mutationFn: (data: { id: string; name: string }) => renameDocumentFolderAction({ data }),
    onSuccess: () => {
      invalidate();
      toast.success("Folder renamed");
      setRenameTarget(null);
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not rename folder")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDocumentFolderAction({ data: { id } }),
    onSuccess: (_, id) => {
      if (folderId === id) setFolderId(null);
      invalidate();
      toast.success("Folder deleted");
      setDeleteTarget(null);
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not delete folder")),
  });

  return (
    <div
      className={cn("flex h-full min-h-0 flex-col pb-3 pt-3", sidebarCollapsed ? "px-0" : "px-2")}
    >
      <button
        type="button"
        onClick={() => setFolderId(null)}
        title="All Documents"
        className={cn(
          "mb-3",
          sidebarStripRowClass({
            collapsed: sidebarCollapsed,
            active: folderId === null,
            tone: "vault",
          }),
          !sidebarCollapsed && "gap-2.5 py-2.5",
        )}
      >
        <Files className="size-4 shrink-0 flex-none text-ink-muted" strokeWidth={1.75} />
        {!sidebarCollapsed ? (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">All Documents</span>
            <span className="text-xs tabular-nums text-ink-faint">{documents.length}</span>
          </>
        ) : null}
      </button>

      {!sidebarCollapsed ? (
        <div className="mb-1.5 flex items-center justify-between px-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
            Folders
          </div>
          <button
            type="button"
            aria-label="Create folder"
            title="Create folder"
            className="grid size-6 place-items-center rounded-md text-brand transition-colors hover:bg-brand/10"
            onClick={() => setCreateOpen(true)}
          >
            <FolderPlus className="size-3.5" strokeWidth={2} />
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto no-scrollbar">
        {workspace.isLoading && !sidebarCollapsed && (
          <div className="space-y-2 px-1 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        )}

        {visible.map((f) => (
          <div
            key={f.id}
            className={cn("group relative", sidebarCollapsed && "flex justify-center")}
          >
            <button
              type="button"
              title={f.name}
              onClick={() => setFolderId(f.id)}
              className={cn(
                sidebarStripRowClass({
                  collapsed: sidebarCollapsed,
                  active: folderId === f.id,
                  tone: "vault",
                }),
                !sidebarCollapsed && "gap-2.5 py-2.5",
              )}
            >
              <Folder
                className={cn(
                  "size-4 shrink-0",
                  folderId === f.id ? "text-amber-600" : "text-amber-600",
                )}
                strokeWidth={1.5}
                fill="currentColor"
              />
              {!sidebarCollapsed ? (
                <>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                    {f.name}
                  </span>
                  <span className="text-[11px] tabular-nums text-ink-faint group-hover:opacity-0">
                    {counts[f.id] ?? 0}
                  </span>
                </>
              ) : null}
            </button>
            {!sidebarCollapsed ? (
              <div className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 gap-0.5 group-hover:flex">
                <button
                  type="button"
                  aria-label={`Rename ${f.name}`}
                  className="inline-flex size-6 items-center justify-center rounded-md bg-surface text-ink-muted shadow-sm hover:text-ink"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenameTarget({ id: f.id, name: f.name });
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
                    setDeleteTarget({ id: f.id, name: f.name });
                  }}
                >
                  <Trash2 className="size-3" strokeWidth={1.75} />
                </button>
              </div>
            ) : null}
          </div>
        ))}

        {!sidebarCollapsed && hasOverflow ? (
          <button
            type="button"
            onClick={() => setFoldersExpanded(!foldersExpanded)}
            className="mt-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-brand transition-opacity hover:opacity-80"
            aria-expanded={foldersExpanded}
          >
            {foldersExpanded ? "Show less" : "Show more"}
            {foldersExpanded ? (
              <ChevronUp className="size-3.5" strokeWidth={2} aria-hidden />
            ) : (
              <ChevronDown className="size-3.5" strokeWidth={2} aria-hidden />
            )}
          </button>
        ) : null}

        {sidebarCollapsed && hasOverflow ? (
          <button
            type="button"
            title={foldersExpanded ? "Show fewer folders" : "Show more folders"}
            aria-label={foldersExpanded ? "Show fewer folders" : "Show more folders"}
            onClick={() => setFoldersExpanded(!foldersExpanded)}
            className={cn(
              "mt-1",
              sidebarStripRowClass({
                collapsed: true,
                active: false,
                tone: "vault",
              }),
            )}
          >
            <MoreHorizontal className="size-4 text-brand" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>

      <NameDialog
        open={createOpen}
        title="New folder"
        description="Give this folder a name."
        confirmLabel="Create"
        busy={createMutation.isPending}
        onOpenChange={setCreateOpen}
        onConfirm={async (name) => {
          await createMutation.mutateAsync(name);
        }}
      />
      <NameDialog
        open={Boolean(renameTarget)}
        title="Rename folder"
        initialValue={renameTarget?.name ?? ""}
        currentValue={renameTarget?.name}
        confirmLabel="Save"
        busy={renameMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        onConfirm={async (name) => {
          if (!renameTarget) return;
          await renameMutation.mutateAsync({ id: renameTarget.id, name });
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete folder?"
        description={
          deleteTarget
            ? `Delete folder "${deleteTarget.name}"? Documents in this folder are removed with the folder.`
            : "Delete this folder?"
        }
        confirmLabel="Delete"
        destructive
        busy={deleteMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
