import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Grid2X2,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  MoreHorizontal,
  Plus,
  Upload,
  X,
  CloudUpload,
  AlertCircle,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useDocumentsUi, type DocSort, type DocTypeFilter } from "@/lib/documents-ui-store";
import {
  createDocumentFolderAction,
  deleteDocumentAction,
  listDocumentsWorkspaceAction,
  type DocumentsListResult,
  moveDocumentAction,
  renameDocumentAction,
  toActionMessage,
  uploadDocumentAction,
  type ClientDocument,
  type ClientFolder,
} from "@/lib/documents/server-actions";
import {
  DOCUMENT_MAX_SIZE_LABEL,
  formatBytes,
  kindFromMime,
  validateDocumentFile,
} from "@/lib/documents/upload-guards";
import { DOCUMENTS_QUERY_KEY } from "@/lib/documents/query-keys";
import { fetchDocumentContent } from "@/lib/documents/fetch-document-content";
import { previewFailureKind } from "@/lib/documents/preview-core";
import { buildLoginRedirectFor } from "@/config";

import { DocumentPreviewModal } from "@/components/docs/DocumentPreviewModal";
import { DocumentRowActions, type DocumentActionId } from "@/components/docs/DocumentRowActions";
import { FolderPickerDialog } from "@/components/docs/FolderPickerDialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IndeterminateCheckbox } from "@/components/ui/indeterminate-checkbox";
import { NameDialog } from "@/components/ui/name-dialog";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

export { DOCUMENTS_QUERY_KEY, FOLDER_PREVIEW_LIMIT } from "@/lib/documents/query-keys";

function relativeTime(iso?: string) {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function TypeIcon({
  kind,
  className,
}: {
  kind: ReturnType<typeof kindFromMime>;
  className?: string;
}) {
  if (kind === "image") return <ImageIcon className={className ?? "size-4"} strokeWidth={1.75} />;
  if (kind === "sheet")
    return <FileSpreadsheet className={className ?? "size-4"} strokeWidth={1.75} />;
  return <FileText className={className ?? "size-4"} strokeWidth={1.75} />;
}

function typeBadgeStyles(kind: ReturnType<typeof kindFromMime>) {
  switch (kind) {
    case "image":
      return "bg-sky-500/12 text-sky-700 dark:text-sky-300";
    case "pdf":
      return "bg-rose-500/12 text-rose-700 dark:text-rose-300";
    case "sheet":
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
    case "doc":
      return "bg-brand/12 text-brand";
    default:
      return "bg-muted text-ink-muted";
  }
}

function TypeBadge({ kind }: { kind: ReturnType<typeof kindFromMime> }) {
  const label =
    kind === "image"
      ? "IMAGE"
      : kind === "pdf"
        ? "PDF"
        : kind === "sheet"
          ? "SHEET"
          : kind === "doc"
            ? "DOC"
            : "FILE";
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-md px-1.5 text-[10px] font-semibold tracking-wide",
        typeBadgeStyles(kind),
      )}
    >
      {label}
    </span>
  );
}

function matchesType(doc: ClientDocument, filter: DocTypeFilter) {
  if (filter === "all") return true;
  const kind = kindFromMime(doc.mimeType, doc.title);
  if (filter === "pdf") return kind === "pdf";
  if (filter === "images") return kind === "image";
  if (filter === "documents") return kind === "doc" || kind === "pdf";
  if (filter === "sheets") return kind === "sheet";
  return kind === "other";
}

function sortDocs(docs: ClientDocument[], sort: DocSort) {
  const copy = [...docs];
  copy.sort((a, b) => {
    switch (sort) {
      case "name-asc":
        return a.title.localeCompare(b.title);
      case "name-desc":
        return b.title.localeCompare(a.title);
      case "size":
        return b.sizeBytes - a.sizeBytes;
      case "added":
        return Date.parse(b.createdAt || "") - Date.parse(a.createdAt || "");
      case "modified":
      default:
        return (
          Date.parse(b.updatedAt || b.createdAt || "") -
          Date.parse(a.updatedAt || a.createdAt || "")
        );
    }
  });
  return copy;
}

function fileToBase64(file: File, onProgress?: (ratio: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(event.loaded / event.total);
      }
    };
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1]! : result;
      onProgress?.(1);
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function patchDocumentTitle(queryClient: QueryClient, id: string, title: string) {
  queryClient.setQueryData(DOCUMENTS_QUERY_KEY, (old: DocumentsListResult | undefined) => {
    if (!old) return old;
    return {
      ...old,
      documents: old.documents.map((doc) => (doc.id === id ? { ...doc, title } : doc)),
    };
  });
}

function triggerBrowserDownload(bytes: Uint8Array, contentType: string, filename: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: contentType || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * Documents main workspace — list/grid, upload, preview, management actions.
 * Folder nav lives in DocumentsWorkspaceSidebar (shared query + UI store).
 */
export function DocumentsPage() {
  const queryClient = useQueryClient();
  const openShare = useUI((s) => s.openShare);

  const folderId = useDocumentsUi((s) => s.folderId);
  const selectedIds = useDocumentsUi((s) => s.selectedIds);
  const previewId = useDocumentsUi((s) => s.previewId);
  const viewMode = useDocumentsUi((s) => s.viewMode);
  const typeFilter = useDocumentsUi((s) => s.typeFilter);
  const sort = useDocumentsUi((s) => s.sort);
  const uploadOpen = useDocumentsUi((s) => s.uploadOpen);
  const search = useDocumentsUi((s) => s.search);

  const setSelectedIds = useDocumentsUi((s) => s.setSelectedIds);
  const toggleSelected = useDocumentsUi((s) => s.toggleSelected);
  const clearSelection = useDocumentsUi((s) => s.clearSelection);
  const setPreviewId = useDocumentsUi((s) => s.setPreviewId);
  const setViewMode = useDocumentsUi((s) => s.setViewMode);
  const setTypeFilter = useDocumentsUi((s) => s.setTypeFilter);
  const setSort = useDocumentsUi((s) => s.setSort);
  const setUploadOpen = useDocumentsUi((s) => s.setUploadOpen);
  const setSearch = useDocumentsUi((s) => s.setSearch);

  const [renameTarget, setRenameTarget] = useState<ClientDocument | null>(null);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<ClientDocument | null>(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ClientDocument | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const workspaceQuery = useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => listDocumentsWorkspaceAction(),
    staleTime: 30_000,
  });
  const firstVisitSkeleton = useFirstVisitSkeleton("documents", Boolean(workspaceQuery.data));

  const documents = workspaceQuery.data?.documents ?? [];
  const folders = workspaceQuery.data?.folders ?? [];
  const folderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) map.set(f.id, f.name);
    return map;
  }, [folders]);

  const filtered = useMemo(() => {
    let rows = documents;
    if (folderId) rows = rows.filter((d) => d.folderId === folderId);
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter((d) => {
        const folderName = d.folderId ? (folderNameById.get(d.folderId) ?? "") : "";
        return (
          d.title.toLowerCase().includes(q) ||
          (d.mimeType || "").toLowerCase().includes(q) ||
          folderName.toLowerCase().includes(q)
        );
      });
    }
    rows = rows.filter((d) => matchesType(d, typeFilter));
    return sortDocs(rows, sort);
  }, [documents, folderId, search, typeFilter, sort, folderNameById]);

  const previewOpen = Boolean(previewId);
  const previewDocuments = useMemo(() => {
    if (previewId && !filtered.some((d) => d.id === previewId)) return documents;
    return filtered;
  }, [documents, filtered, previewId]);
  const currentFolderName = folderId ? (folderNameById.get(folderId) ?? "Folder") : "All Documents";

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });

  const createFolderMutation = useMutation({
    mutationFn: (name: string) => createDocumentFolderAction({ data: { name } }),
    onSuccess: () => {
      invalidate();
      toast.success("Folder created");
      setCreateFolderOpen(false);
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not create folder")),
  });

  const renameMutation = useMutation({
    mutationFn: (data: { id: string; title: string }) => renameDocumentAction({ data }),
    onSuccess: (_result, vars) => {
      patchDocumentTitle(queryClient, vars.id, vars.title);
      invalidate();
      toast.success("Document renamed");
      setRenameTarget(null);
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not rename")),
  });

  const moveMutation = useMutation({
    mutationFn: (data: { id: string; folderId: string | null }) => moveDocumentAction({ data }),
    onSuccess: () => {
      invalidate();
      clearSelection();
      toast.success("Document moved");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not move")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDocumentAction({ data: { id } }),
    onSuccess: () => {
      invalidate();
      clearSelection();
      toast.success("Document deleted");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not delete")),
  });

  const downloadOne = async (doc: ClientDocument) => {
    try {
      const file = await fetchDocumentContent(doc.id);
      triggerBrowserDownload(file.bytes, file.contentType, file.filename || doc.title);
      toast.success("Download started");
    } catch (e) {
      const message = toActionMessage(e, "Could not download");
      if (previewFailureKind(message) === "auth") {
        toast.error("Your session expired. Sign in again to continue.");
        window.location.assign(buildLoginRedirectFor(window.location.href));
        return;
      }
      toast.error(message);
    }
  };

  const loadMoreDocuments = async () => {
    const current = workspaceQuery.data;
    if (!current?.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listDocumentsWorkspaceAction({ data: { offset: current.nextOffset } });
      queryClient.setQueryData(DOCUMENTS_QUERY_KEY, (old: DocumentsListResult | undefined) => {
        if (!old) return next;
        const seen = new Set(old.documents.map((doc) => doc.id));
        return {
          ...old,
          documents: [...old.documents, ...next.documents.filter((doc) => !seen.has(doc.id))],
          hasMore: next.hasMore,
          nextOffset: next.nextOffset,
        };
      });
    } catch (e) {
      toast.error(toActionMessage(e, "Could not load more documents"));
    } finally {
      setLoadingMore(false);
    }
  };

  const onRename = (doc: ClientDocument) => {
    setRenameTarget(doc);
  };

  const onMove = (doc: ClientDocument) => {
    setMoveTarget(doc);
  };

  const onDelete = (doc: ClientDocument) => {
    setDeleteTarget(doc);
  };

  const runAction = (doc: ClientDocument, action: DocumentActionId) => {
    if (action === "rename") onRename(doc);
    else if (action === "share") openShare(doc.title);
    else if (action === "download") void downloadOne(doc);
    else if (action === "move") onMove(doc);
    else onDelete(doc);
  };

  const deleteFromPreview = async (doc: ClientDocument) => {
    const idx = previewDocuments.findIndex((d) => d.id === doc.id);
    try {
      await deleteDocumentAction({ data: { id: doc.id } });
    } catch (e) {
      toast.error(toActionMessage(e, "Could not delete"));
      throw e;
    }
    invalidate();
    clearSelection();
    toast.success("Document deleted");
    const remaining = previewDocuments.filter((d) => d.id !== doc.id);
    const next = remaining[Math.max(0, idx)] ?? remaining[idx - 1] ?? null;
    setPreviewId(next?.id ?? null);
  };

  const bulkDelete = () => {
    if (!selectedIds.length) return;
    setBulkDeleteOpen(true);
  };

  const bulkMove = () => {
    if (!selectedIds.length) return;
    setBulkMoveOpen(true);
  };

  const allSelected = filtered.length > 0 && filtered.every((doc) => selectedIds.includes(doc.id));
  const someSelected = selectedIds.some((id) => filtered.some((doc) => doc.id === id));
  const selectionMode = selectedIds.length > 0;

  const toggleSelectAll = () => {
    if (allSelected) clearSelection();
    else setSelectedIds(filtered.map((doc) => doc.id));
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
          {/* Toolbar — filters, view, actions on one row */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as DocTypeFilter)}
                className="h-9 appearance-none rounded-xl border border-hairline bg-surface py-0 pl-3 pr-8 text-xs font-medium text-ink outline-none focus:ring-2 focus:ring-brand/25"
                aria-label="File type filter"
              >
                <option value="all">All types</option>
                <option value="pdf">PDF</option>
                <option value="images">Images</option>
                <option value="documents">Documents</option>
                <option value="sheets">Spreadsheets</option>
                <option value="other">Other</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
            </div>

            <div className="relative">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as DocSort)}
                className="h-9 appearance-none rounded-xl border border-hairline bg-surface py-0 pl-3 pr-8 text-xs font-medium text-ink outline-none focus:ring-2 focus:ring-brand/25"
                aria-label="Sort documents"
              >
                <option value="modified">Last modified</option>
                <option value="added">Recently added</option>
                <option value="name-asc">Name A–Z</option>
                <option value="name-desc">Name Z–A</option>
                <option value="size">File size</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
            </div>

            <div className="inline-flex rounded-xl border border-hairline bg-surface p-0.5">
              <button
                type="button"
                aria-label="List view"
                onClick={() => setViewMode("list")}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-lg transition-colors",
                  viewMode === "list" ? "bg-accent text-brand" : "text-ink-muted hover:bg-muted",
                )}
              >
                <LayoutList className="size-4" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setViewMode("grid")}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-lg transition-colors",
                  viewMode === "grid" ? "bg-accent text-brand" : "text-ink-muted hover:bg-muted",
                )}
              >
                <Grid2X2 className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCreateFolderOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-muted/60"
              >
                <Plus className="size-4" strokeWidth={1.75} />
                New Folder
              </button>
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground shadow-float transition-opacity hover:opacity-95"
              >
                <Upload className="size-4" strokeWidth={1.75} />
                Upload Document
              </button>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/20 bg-accent/50 px-3 py-2 text-xs">
              <span className="font-semibold text-ink">{selectedIds.length} selected</span>
              <button
                type="button"
                className="rounded-lg px-2 py-1 hover:bg-muted"
                onClick={bulkMove}
              >
                Move
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-destructive hover:bg-destructive/10"
                onClick={bulkDelete}
              >
                Delete
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-1 hover:bg-muted"
                onClick={clearSelection}
              >
                Clear
              </button>
            </div>
          )}

          <div className="text-xs text-ink-muted">
            {currentFolderName} · {filtered.length} file{filtered.length === 1 ? "" : "s"}
          </div>

          {(workspaceQuery.isLoading || firstVisitSkeleton) && !workspaceQuery.isError ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/70" />
              ))}
            </div>
          ) : workspaceQuery.isError ? (
            <EmptyBlock
              title="Could not load documents"
              description={toActionMessage(
                workspaceQuery.error,
                "Check your connection and try again.",
              )}
              actionLabel="Retry"
              onAction={() => void workspaceQuery.refetch()}
            />
          ) : filtered.length === 0 ? (
            <EmptyBlock
              title={
                search || typeFilter !== "all"
                  ? "No matching documents."
                  : folderId
                    ? "This folder is empty."
                    : "Your documents, all in one place."
              }
              description={
                search || typeFilter !== "all"
                  ? "Try a different name or adjust your filters."
                  : folderId
                    ? "Add documents here to keep everything organized."
                    : "Upload important files and keep them organized in your secure vault."
              }
              actionLabel={search || typeFilter !== "all" ? "Clear filters" : "Upload Document"}
              onAction={() => {
                if (search || typeFilter !== "all") {
                  setSearch("");
                  setTypeFilter("all");
                } else {
                  setUploadOpen(true);
                }
              }}
            />
          ) : viewMode === "list" ? (
            <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-sm">
              <div className="hidden grid-cols-[40px_minmax(0,1.7fr)_minmax(0,0.85fr)_88px_80px_96px_minmax(168px,0.9fr)] gap-2 border-b border-hairline bg-muted/25 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint md:grid">
                <span className="grid place-items-center">
                  <IndeterminateCheckbox
                    checked={allSelected}
                    indeterminate={someSelected && !allSelected}
                    onChange={toggleSelectAll}
                    label="Select all documents"
                  />
                </span>
                <span>Name</span>
                <span>Folder</span>
                <span>Type</span>
                <span>Size</span>
                <span>Modified</span>
                <span>Actions</span>
              </div>
              {filtered.map((doc, i) => {
                const kind = kindFromMime(doc.mimeType, doc.title);
                const selected = selectedIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className={cn(
                      "group grid grid-cols-[40px_minmax(0,1fr)_minmax(120px,0.8fr)] items-center gap-2 px-4 py-3 md:grid-cols-[40px_minmax(0,1.7fr)_minmax(0,0.85fr)_88px_80px_96px_minmax(168px,0.9fr)]",
                      i > 0 && "border-t border-hairline",
                      selected ? "bg-accent/55" : "hover:bg-muted/40",
                    )}
                  >
                    <IndeterminateCheckbox
                      checked={selected}
                      onChange={() => toggleSelected(doc.id)}
                      label={`Select ${doc.title}`}
                      className={cn(
                        "justify-self-center",
                        selectionMode || selected
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      )}
                    />
                    <button
                      type="button"
                      className="flex min-w-0 items-center gap-3 text-left"
                      onClick={() => setPreviewId(doc.id)}
                      onDoubleClick={() => setPreviewId(doc.id)}
                    >
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-xl",
                          kind === "pdf"
                            ? "bg-rose-500/12 text-rose-600"
                            : kind === "image"
                              ? "bg-sky-500/12 text-sky-600"
                              : kind === "sheet"
                                ? "bg-emerald-500/12 text-emerald-600"
                                : "bg-accent text-brand",
                        )}
                      >
                        <TypeIcon kind={kind} />
                      </span>
                      <span className="min-w-0 truncate text-sm font-medium text-ink">
                        {doc.title}
                      </span>
                    </button>
                    <span className="hidden truncate text-xs text-ink-muted md:block">
                      {doc.folderId ? (folderNameById.get(doc.folderId) ?? "—") : "Unfiled"}
                    </span>
                    <span className="hidden md:block">
                      <TypeBadge kind={kind} />
                    </span>
                    <span className="hidden text-xs tabular-nums text-ink-muted md:block">
                      {formatBytes(doc.sizeBytes)}
                    </span>
                    <span className="hidden text-xs text-ink-muted md:block">
                      {relativeTime(doc.updatedAt || doc.createdAt)}
                    </span>
                    <DocumentRowActions onAction={(action) => runAction(doc, action)} />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((doc) => {
                const kind = kindFromMime(doc.mimeType, doc.title);
                const selected = selectedIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className={cn(
                      "group rounded-2xl border border-hairline bg-surface p-3 shadow-sm transition-shadow hover:shadow-float",
                      selected ? "ring-2 ring-brand/30" : "",
                    )}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <IndeterminateCheckbox
                        checked={selected}
                        onChange={() => toggleSelected(doc.id)}
                        label={`Select ${doc.title}`}
                        className={cn(
                          selectionMode || selected
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                        )}
                      />
                      <RowMenu
                        onOpen={() => setPreviewId(doc.id)}
                        onRename={() => onRename(doc)}
                        onMove={() => onMove(doc)}
                        onShare={() => openShare(doc.title)}
                        onDownload={() => void downloadOne(doc)}
                        onDelete={() => onDelete(doc)}
                      />
                    </div>
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => setPreviewId(doc.id)}
                      onDoubleClick={() => setPreviewId(doc.id)}
                    >
                      <div
                        className={cn(
                          "mb-3 grid h-24 place-items-center rounded-xl",
                          kind === "pdf"
                            ? "bg-rose-500/10 text-rose-600"
                            : kind === "image"
                              ? "bg-sky-500/10 text-sky-600"
                              : kind === "sheet"
                                ? "bg-emerald-500/10 text-emerald-600"
                                : "bg-accent text-brand",
                        )}
                      >
                        <TypeIcon kind={kind} className="size-8" />
                      </div>
                      <div className="truncate text-sm font-medium text-ink">{doc.title}</div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <TypeBadge kind={kind} />
                        <span className="text-[11px] text-ink-muted">
                          {formatBytes(doc.sizeBytes)}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {workspaceQuery.data?.hasMore ? (
            <div className="flex flex-col items-center gap-2 pt-1">
              <p className="text-xs text-ink-muted">
                Showing the first {documents.length} documents. Load more to see the rest.
              </p>
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMoreDocuments()}
                className="inline-flex h-9 items-center rounded-lg border border-hairline bg-surface px-3 text-sm font-medium text-ink hover:bg-muted disabled:opacity-60"
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {uploadOpen && (
        <UploadFlow
          folders={folders}
          defaultFolderId={folderId}
          onClose={() => setUploadOpen(false)}
          onDone={() => {
            invalidate();
            setUploadOpen(false);
          }}
        />
      )}

      <DocumentPreviewModal
        open={previewOpen}
        documents={previewDocuments}
        documentId={previewId}
        folderNameFor={(doc) =>
          doc.folderId ? (folderNameById.get(doc.folderId) ?? "—") : "Unfiled"
        }
        onClose={() => setPreviewId(null)}
        onNavigate={(id) => setPreviewId(id)}
        onRename={onRename}
        onMove={onMove}
        onShare={(doc) => openShare(doc.title)}
        onDownload={(doc) => void downloadOne(doc)}
        onDelete={deleteFromPreview}
      />

      <NameDialog
        open={createFolderOpen}
        title="New folder"
        description="Give this folder a name."
        confirmLabel="Create"
        busy={createFolderMutation.isPending}
        onOpenChange={setCreateFolderOpen}
        onConfirm={async (name) => {
          await createFolderMutation.mutateAsync(name);
        }}
      />
      <NameDialog
        open={Boolean(renameTarget)}
        title="Rename document"
        initialValue={renameTarget?.title ?? ""}
        currentValue={renameTarget?.title}
        confirmLabel="Save"
        busy={renameMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        onConfirm={async (title) => {
          if (!renameTarget) return;
          await renameMutation.mutateAsync({ id: renameTarget.id, title });
        }}
      />
      <FolderPickerDialog
        open={Boolean(moveTarget)}
        title="Move document"
        description={moveTarget ? `Choose a folder for "${moveTarget.title}".` : undefined}
        folders={folders}
        busy={moveMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
        onPick={(folderIdNext) => {
          if (!moveTarget) return;
          moveMutation.mutate(
            { id: moveTarget.id, folderId: folderIdNext },
            { onSuccess: () => setMoveTarget(null) },
          );
        }}
      />
      <FolderPickerDialog
        open={bulkMoveOpen}
        title="Move selected documents"
        description={`Choose a folder for ${selectedIds.length} file${selectedIds.length === 1 ? "" : "s"}.`}
        folders={folders}
        onOpenChange={setBulkMoveOpen}
        onPick={(folderIdNext) => {
          void (async () => {
            for (const id of selectedIds) {
              await moveDocumentAction({ data: { id, folderId: folderIdNext } });
            }
            invalidate();
            clearSelection();
            setBulkMoveOpen(false);
            toast.success("Moved");
          })();
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete document?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}"? This removes it from your vault.`
            : "Delete this document?"
        }
        confirmLabel="Delete"
        destructive
        busy={deleteMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id, {
            onSuccess: () => {
              if (previewId === deleteTarget.id) setPreviewId(null);
              setDeleteTarget(null);
            },
          });
        }}
      />
      <ConfirmDialog
        open={bulkDeleteOpen}
        title="Delete selected documents?"
        description={`Delete ${selectedIds.length} document${selectedIds.length === 1 ? "" : "s"}? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onOpenChange={setBulkDeleteOpen}
        onConfirm={() => {
          void (async () => {
            for (const id of selectedIds) {
              try {
                await deleteDocumentAction({ data: { id } });
              } catch (e) {
                toast.error(toActionMessage(e, "Could not delete one or more files"));
                break;
              }
            }
            invalidate();
            clearSelection();
            setBulkDeleteOpen(false);
          })();
        }}
      />
    </div>
  );
}

function RowMenu({
  onOpen,
  onRename,
  onMove,
  onShare,
  onDownload,
  onDelete,
}: {
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  onShare: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Document actions"
        className="inline-flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-muted"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal className="size-4" strokeWidth={1.75} />
      </button>
      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-10 cursor-default"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-hairline bg-surface py-1 shadow-lg">
            {[
              ["Open", onOpen],
              ["Rename", onRename],
              ["Share", onShare],
              ["Download", onDownload],
              ["Move", onMove],
              ["Delete", onDelete],
            ].map(([label, fn]) => (
              <button
                key={String(label)}
                type="button"
                className={cn(
                  "block w-full px-3 py-1.5 text-left text-xs hover:bg-muted",
                  label === "Delete" ? "text-destructive" : "text-ink",
                )}
                onClick={() => {
                  setOpen(false);
                  (fn as () => void)();
                }}
              >
                {label as string}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EmptyBlock({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-hairline px-6 py-16 text-center">
      <FileText className="mb-3 size-8 text-ink-faint" strokeWidth={1.5} />
      <div className="text-sm font-semibold text-ink">{title}</div>
      <p className="mt-1 max-w-sm text-xs text-ink-muted">{description}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground"
      >
        {actionLabel}
      </button>
    </div>
  );
}

type UploadItem = {
  id: string;
  file: File;
  status: "queued" | "reading" | "uploading" | "done" | "failed" | "cancelled";
  progress: number | null;
  error?: string;
};

function UploadFlow({
  folders,
  defaultFolderId,
  onClose,
  onDone,
}: {
  folders: ClientFolder[];
  defaultFolderId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [destFolderId, setDestFolderId] = useState<string | null>(defaultFolderId);
  const [phase, setPhase] = useState<"pick" | "progress" | "done">("pick");
  const uploading = items.some((i) => i.status === "uploading");

  const addFiles = (list: FileList | File[]) => {
    const next: UploadItem[] = [];
    for (const file of Array.from(list)) {
      const err = validateDocumentFile(file);
      if (err) {
        toast.error(`${file.name}: ${err}`);
        continue;
      }
      if (items.some((i) => i.file.name === file.name && i.file.size === file.size)) continue;
      next.push({
        id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
        file,
        status: "queued",
        progress: null,
      });
    }
    if (next.length) setItems((prev) => [...prev, ...next]);
  };

  const cancelRef = useRef(false);
  const knownProgress = items.filter((i) => i.progress != null);
  const overall =
    knownProgress.length === 0
      ? null
      : Math.round(knownProgress.reduce((s, i) => s + (i.progress ?? 0), 0) / knownProgress.length);

  const uploadOne = async (item: UploadItem) => {
    if (cancelRef.current) {
      setItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: "cancelled", progress: null } : p)),
      );
      return;
    }
    setItems((prev) =>
      prev.map((p) =>
        p.id === item.id ? { ...p, status: "reading", progress: 0, error: undefined } : p,
      ),
    );
    try {
      const base64 = await fileToBase64(item.file, (ratio) => {
        setItems((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, progress: Math.round(ratio * 100) } : p)),
        );
      });
      if (cancelRef.current) {
        setItems((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, status: "cancelled", progress: null } : p)),
        );
        return;
      }
      setItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: "uploading", progress: null } : p)),
      );
      await uploadDocumentAction({
        data: {
          filename: item.file.name,
          mimeType: item.file.type || undefined,
          folderId: destFolderId,
          base64,
        },
      });
      setItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: "done", progress: 100 } : p)),
      );
    } catch (e) {
      setItems((prev) =>
        prev.map((p) =>
          p.id === item.id
            ? {
                ...p,
                status: "failed",
                progress: null,
                error: toActionMessage(e, "Upload failed"),
              }
            : p,
        ),
      );
    }
  };

  const startUpload = async () => {
    if (!items.length) return;
    cancelRef.current = false;
    setPhase("progress");
    for (const item of items) {
      if (item.status === "done") continue;
      await uploadOne(item);
    }
    setPhase("done");
    if (!cancelRef.current) {
      const failed = items.filter((i) => i.status === "failed").length;
      if (!failed) {
        toast.success("Upload complete");
        onDone();
      }
    }
  };

  const retryFailed = async () => {
    const failed = items.filter((i) => i.status === "failed" || i.status === "cancelled");
    cancelRef.current = false;
    setItems((prev) =>
      prev.map((p) =>
        p.status === "failed" || p.status === "cancelled"
          ? { ...p, status: "queued", progress: null, error: undefined }
          : p,
      ),
    );
    setPhase("progress");
    for (const item of failed) {
      await uploadOne(item);
    }
    setPhase("done");
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-ink">
              {phase === "progress" ? "Uploading Documents" : "Upload Document"}
            </div>
            <div className="text-xs text-ink-muted">Add files to your secure vault.</div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="inline-flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-muted disabled:opacity-40"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {phase === "pick" && (
            <>
              <label
                className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-brand/35 bg-accent/30 px-4 py-10 text-center hover:bg-accent/50"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  addFiles(e.dataTransfer.files);
                }}
              >
                <CloudUpload className="size-8 text-brand" strokeWidth={1.5} />
                <div className="text-sm font-semibold text-ink">
                  Drag and drop files here or click to browse
                </div>
                <div className="text-xs text-ink-muted">
                  PDF, JPG, PNG, DOC, DOCX, XLS, ZIP · max {DOCUMENT_MAX_SIZE_LABEL}
                </div>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,.txt,.md,.csv,.zip"
                  onChange={(e) => {
                    if (e.target.files) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>

              <label className="mt-4 block text-xs font-medium text-ink-muted">
                Upload to
                <select
                  className="mt-1 h-9 w-full rounded-lg border border-hairline bg-surface px-2 text-sm text-ink"
                  value={destFolderId ?? ""}
                  onChange={(e) => setDestFolderId(e.target.value || null)}
                >
                  <option value="">All Documents / Unfiled</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>

              {items.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-2 rounded-xl border border-hairline px-3 py-2"
                    >
                      <FileText className="size-4 shrink-0 text-brand" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-ink">
                          {item.file.name}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {formatBytes(item.file.size)}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove file"
                        className="text-ink-faint hover:text-ink"
                        onClick={() => setItems((prev) => prev.filter((p) => p.id !== item.id))}
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {(phase === "progress" || phase === "done") && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">
                  {items.filter((i) => i.status === "done").length} of {items.length} files uploaded
                </span>
                <span className="font-semibold tabular-nums text-ink">
                  {overall == null ? "Working…" : `${overall}%`}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full bg-brand transition-[width]",
                    overall == null && "w-1/3 animate-pulse",
                  )}
                  style={overall == null ? undefined : { width: `${overall}%` }}
                />
              </div>
              <ul className="space-y-2">
                {items.map((item) => (
                  <li key={item.id} className="rounded-xl border border-hairline px-3 py-2">
                    <div className="flex items-center gap-2">
                      <FileText className="size-4 text-brand" />
                      <div className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                        {item.file.name}
                      </div>
                      {item.status === "done" && <CheckCircle2 className="size-4 text-success" />}
                      {item.status === "failed" && (
                        <AlertCircle className="size-4 text-destructive" />
                      )}
                      {(item.status === "uploading" || item.status === "reading") && (
                        <Loader2 className="size-4 animate-spin text-brand" />
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      {item.status === "done" && "Completed"}
                      {item.status === "reading" &&
                        (item.progress == null
                          ? "Reading file…"
                          : `Reading file ${item.progress}%`)}
                      {item.status === "uploading" && "Uploading…"}
                      {item.status === "queued" && "Waiting"}
                      {item.status === "cancelled" && "Cancelled"}
                      {item.status === "failed" && (item.error || "Failed")}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-hairline px-4 py-3">
          {phase === "pick" && (
            <>
              <button
                type="button"
                className="h-9 rounded-lg px-3 text-sm text-ink-muted hover:bg-muted"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!items.length}
                onClick={() => void startUpload()}
                className="h-9 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground disabled:opacity-40"
              >
                Upload
              </button>
            </>
          )}
          {phase === "progress" && (
            <button
              type="button"
              className="h-9 rounded-lg border border-hairline px-3 text-sm"
              onClick={() => {
                cancelRef.current = true;
                onClose();
              }}
            >
              Cancel All
            </button>
          )}
          {phase === "done" && (
            <>
              {items.some((i) => i.status === "failed" || i.status === "cancelled") && (
                <button
                  type="button"
                  className="h-9 rounded-lg border border-hairline px-3 text-sm"
                  onClick={() => void retryFailed()}
                >
                  Retry failed
                </button>
              )}
              <button
                type="button"
                className="h-9 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground"
                onClick={onDone}
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Shared workspace query for sidebar + page. */
export function useDocumentsWorkspaceQuery() {
  return useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => listDocumentsWorkspaceAction(),
    staleTime: 30_000,
  });
}
