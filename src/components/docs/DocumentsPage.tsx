import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  Grid2X2,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
  CloudUpload,
  AlertCircle,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useDocumentsUi, type DocSort, type DocTypeFilter } from "@/lib/documents-ui-store";
import {
  createDocumentFolderAction,
  deleteDocumentAction,
  downloadDocumentAction,
  listDocumentsWorkspaceAction,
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
  if (kind === "sheet") return <FileSpreadsheet className={className ?? "size-4"} strokeWidth={1.75} />;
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

function DocumentsHero() {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-brand/15 bg-gradient-to-br from-[#5B8DEF] via-[#4A7AE8] to-[#3D6FE0] px-5 py-5 text-white shadow-float sm:px-7 sm:py-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-10 size-48 rounded-full bg-white/10 blur-2xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-16 left-1/3 size-56 rounded-full bg-white/10 blur-3xl"
      />
      <div className="relative flex items-center justify-between gap-6">
        <div className="min-w-0 max-w-xl">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.65rem]">Documents</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-white/85">
            Store, organize and access your important documents securely.
          </p>
        </div>
        <div className="relative hidden shrink-0 sm:block" aria-hidden>
          <div className="relative grid size-[4.75rem] place-items-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/25 backdrop-blur-sm">
            <Folder className="size-10 text-amber-200" strokeWidth={1.5} fill="currentColor" />
            <span className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-white text-brand shadow-md ring-2 ring-[#4A7AE8]">
              <Lock className="size-3.5" strokeWidth={2.25} />
            </span>
          </div>
        </div>
      </div>
    </section>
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
        return Date.parse(b.updatedAt || b.createdAt || "") - Date.parse(a.updatedAt || a.createdAt || "");
    }
  });
  return copy;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1]! : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function triggerBrowserDownload(base64: string, contentType: string, filename: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
  const search = useDocumentsUi((s) => s.search);
  const uploadOpen = useDocumentsUi((s) => s.uploadOpen);

  const setSelectedIds = useDocumentsUi((s) => s.setSelectedIds);
  const toggleSelected = useDocumentsUi((s) => s.toggleSelected);
  const clearSelection = useDocumentsUi((s) => s.clearSelection);
  const setPreviewId = useDocumentsUi((s) => s.setPreviewId);
  const setViewMode = useDocumentsUi((s) => s.setViewMode);
  const setTypeFilter = useDocumentsUi((s) => s.setTypeFilter);
  const setSort = useDocumentsUi((s) => s.setSort);
  const setSearch = useDocumentsUi((s) => s.setSearch);
  const setUploadOpen = useDocumentsUi((s) => s.setUploadOpen);

  const workspaceQuery = useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => listDocumentsWorkspaceAction(),
    staleTime: 30_000,
  });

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
        const folderName = d.folderId ? folderNameById.get(d.folderId) ?? "" : "";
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

  const previewDoc = documents.find((d) => d.id === previewId) ?? null;
  const currentFolderName = folderId
    ? folderNameById.get(folderId) ?? "Folder"
    : "All Documents";

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });

  const renameMutation = useMutation({
    mutationFn: (data: { id: string; title: string }) => renameDocumentAction({ data }),
    onSuccess: () => {
      invalidate();
      toast.success("Document renamed");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not rename")),
  });

  const moveMutation = useMutation({
    mutationFn: (data: { id: string; folderId: string | null }) =>
      moveDocumentAction({ data }),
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
      setPreviewId(null);
      toast.success("Document deleted");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not delete")),
  });

  const downloadOne = async (doc: ClientDocument) => {
    try {
      const file = await downloadDocumentAction({ data: { id: doc.id } });
      triggerBrowserDownload(
        file.base64,
        file.contentType,
        file.filename || doc.title,
      );
      toast.success("Download started");
    } catch (e) {
      toast.error(toActionMessage(e, "Could not download"));
    }
  };

  const onRename = (doc: ClientDocument) => {
    const next = window.prompt("Rename document", doc.title)?.trim();
    if (!next || next === doc.title) return;
    renameMutation.mutate({ id: doc.id, title: next });
  };

  const onMove = (doc: ClientDocument) => {
    const choices = ["(All / Unfiled)", ...folders.map((f) => f.name)];
    const pick = window.prompt(
      `Move "${doc.title}" to folder:\n${choices.map((c, i) => `${i}. ${c}`).join("\n")}`,
      "0",
    );
    if (pick == null) return;
    const idx = Number(pick);
    if (!Number.isFinite(idx) || idx < 0 || idx >= choices.length) {
      toast.error("Invalid folder choice");
      return;
    }
    const folderIdNext = idx === 0 ? null : folders[idx - 1]!.id;
    moveMutation.mutate({ id: doc.id, folderId: folderIdNext });
  };

  const onDelete = (doc: ClientDocument) => {
    if (!window.confirm(`Delete "${doc.title}"? This removes it from your vault.`)) return;
    deleteMutation.mutate(doc.id);
  };

  const bulkDelete = () => {
    if (!selectedIds.length) return;
    if (!window.confirm(`Delete ${selectedIds.length} document(s)?`)) return;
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
    })();
  };

  const bulkMove = () => {
    if (!selectedIds.length) return;
    const choices = ["(All / Unfiled)", ...folders.map((f) => f.name)];
    const pick = window.prompt(
      `Move ${selectedIds.length} file(s) to:\n${choices.map((c, i) => `${i}. ${c}`).join("\n")}`,
      "0",
    );
    if (pick == null) return;
    const idx = Number(pick);
    if (!Number.isFinite(idx) || idx < 0 || idx >= choices.length) return;
    const folderIdNext = idx === 0 ? null : folders[idx - 1]!.id;
    void (async () => {
      for (const id of selectedIds) {
        await moveDocumentAction({ data: { id, folderId: folderIdNext } });
      }
      invalidate();
      clearSelection();
      toast.success("Moved");
    })();
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
          <DocumentsHero />

          {/* Toolbar — search, filters, view, actions on one row */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1 basis-[14rem]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search documents..."
                className="h-9 w-full rounded-xl border border-hairline bg-surface pl-8 pr-8 text-sm outline-none transition-shadow focus:ring-2 focus:ring-brand/25"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
                  onClick={() => setSearch("")}
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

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
              <CreateFolderButton onCreated={invalidate} />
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
              <button type="button" className="rounded-lg px-2 py-1 hover:bg-muted" onClick={bulkMove}>
                Move
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-destructive hover:bg-destructive/10"
                onClick={bulkDelete}
              >
                Delete
              </button>
              <button type="button" className="rounded-lg px-2 py-1 hover:bg-muted" onClick={clearSelection}>
                Clear
              </button>
            </div>
          )}

          <div className="text-xs text-ink-muted">
            {currentFolderName} · {filtered.length} file{filtered.length === 1 ? "" : "s"}
          </div>

          {workspaceQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/70" />
              ))}
            </div>
          ) : workspaceQuery.isError ? (
            <EmptyBlock
              title="Could not load documents"
              description={toActionMessage(workspaceQuery.error, "Check your connection and try again.")}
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
              <div className="hidden grid-cols-[40px_minmax(0,1.7fr)_minmax(0,0.85fr)_88px_80px_96px_44px] gap-2 border-b border-hairline bg-muted/25 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint md:grid">
                <span />
                <span>Name</span>
                <span>Folder</span>
                <span>Type</span>
                <span>Size</span>
                <span>Modified</span>
                <span />
              </div>
              {filtered.map((doc, i) => {
                const kind = kindFromMime(doc.mimeType, doc.title);
                const selected = selectedIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className={cn(
                      "grid grid-cols-[40px_minmax(0,1fr)_44px] items-center gap-2 px-4 py-3 md:grid-cols-[40px_minmax(0,1.7fr)_minmax(0,0.85fr)_88px_80px_96px_44px]",
                      i > 0 && "border-t border-hairline",
                      selected ? "bg-accent/55" : "hover:bg-muted/40",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleSelected(doc.id)}
                      aria-label={`Select ${doc.title}`}
                      className="size-4 accent-[var(--color-brand,#2863E9)]"
                    />
                    <button
                      type="button"
                      className="flex min-w-0 items-center gap-3 text-left"
                      onClick={() => setPreviewId(doc.id)}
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
                      <span className="min-w-0 truncate text-sm font-medium text-ink">{doc.title}</span>
                    </button>
                    <span className="hidden truncate text-xs text-ink-muted md:block">
                      {doc.folderId ? folderNameById.get(doc.folderId) ?? "—" : "Unfiled"}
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
                    <RowMenu
                      onOpen={() => setPreviewId(doc.id)}
                      onRename={() => onRename(doc)}
                      onMove={() => onMove(doc)}
                      onShare={() => openShare(doc.title)}
                      onDownload={() => void downloadOne(doc)}
                      onDelete={() => onDelete(doc)}
                    />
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
                      "rounded-2xl border border-hairline bg-surface p-3 shadow-sm transition-shadow hover:shadow-float",
                      selected ? "ring-2 ring-brand/30" : "",
                    )}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSelected(doc.id)}
                        aria-label={`Select ${doc.title}`}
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

      {previewDoc && (
        <PreviewOverlay
          doc={previewDoc}
          folderName={
            previewDoc.folderId
              ? folderNameById.get(previewDoc.folderId) ?? "—"
              : "Unfiled"
          }
          onClose={() => setPreviewId(null)}
          onRename={() => onRename(previewDoc)}
          onMove={() => onMove(previewDoc)}
          onShare={() => openShare(previewDoc.title)}
          onDownload={() => void downloadOne(previewDoc)}
          onDelete={() => onDelete(previewDoc)}
        />
      )}
    </div>
  );
}

function CreateFolderButton({ onCreated }: { onCreated: () => void }) {
  const mutation = useMutation({
    mutationFn: (name: string) => createDocumentFolderAction({ data: { name } }),
    onSuccess: () => {
      onCreated();
      toast.success("Folder created");
    },
    onError: (e) => toast.error(toActionMessage(e, "Could not create folder")),
  });

  return (
    <button
      type="button"
      onClick={() => {
        const name = window.prompt("Folder name")?.trim();
        if (!name) return;
        mutation.mutate(name);
      }}
      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-muted/60"
    >
      <Plus className="size-4" strokeWidth={1.75} />
      New Folder
    </button>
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
          <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-xl border border-hairline bg-surface py-1 shadow-lg">
            {[
              ["Open", onOpen],
              ["Rename", onRename],
              ["Move", onMove],
              ["Share", onShare],
              ["Download", onDownload],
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
  status: "queued" | "uploading" | "done" | "failed";
  progress: number;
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
        progress: 0,
      });
    }
    if (next.length) setItems((prev) => [...prev, ...next]);
  };

  const overall =
    items.length === 0
      ? 0
      : Math.round(items.reduce((s, i) => s + i.progress, 0) / items.length);

  const startUpload = async () => {
    if (!items.length) return;
    setPhase("progress");
    for (const item of items) {
      if (item.status === "done") continue;
      setItems((prev) =>
        prev.map((p) =>
          p.id === item.id ? { ...p, status: "uploading", progress: 8, error: undefined } : p,
        ),
      );
      try {
        const base64 = await fileToBase64(item.file);
        setItems((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, progress: 55 } : p)),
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
          prev.map((p) =>
            p.id === item.id ? { ...p, status: "done", progress: 100 } : p,
          ),
        );
      } catch (e) {
        setItems((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? {
                  ...p,
                  status: "failed",
                  progress: 0,
                  error: toActionMessage(e, "Upload failed"),
                }
              : p,
          ),
        );
      }
    }
    setPhase("done");
    const failed = items.filter((i) => i.status === "failed").length;
    if (!failed) {
      toast.success("Upload complete");
      onDone();
    }
  };

  const retryFailed = async () => {
    const failed = items.filter((i) => i.status === "failed");
    setItems((prev) =>
      prev.map((p) =>
        p.status === "failed" ? { ...p, status: "queued", progress: 0, error: undefined } : p,
      ),
    );
    setPhase("progress");
    for (const item of failed) {
      setItems((prev) =>
        prev.map((p) =>
          p.id === item.id ? { ...p, status: "uploading", progress: 8 } : p,
        ),
      );
      try {
        const base64 = await fileToBase64(item.file);
        await uploadDocumentAction({
          data: {
            filename: item.file.name,
            mimeType: item.file.type || undefined,
            folderId: destFolderId,
            base64,
          },
        });
        setItems((prev) =>
          prev.map((p) =>
            p.id === item.id ? { ...p, status: "done", progress: 100 } : p,
          ),
        );
      } catch (e) {
        setItems((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? { ...p, status: "failed", error: toActionMessage(e, "Upload failed") }
              : p,
          ),
        );
      }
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
                <div className="text-sm font-semibold text-ink">Drag and drop files here or click to browse</div>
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
                        <div className="truncate text-xs font-medium text-ink">{item.file.name}</div>
                        <div className="text-[11px] text-ink-muted">{formatBytes(item.file.size)}</div>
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
                <span className="font-semibold tabular-nums text-ink">{overall}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-brand transition-[width]" style={{ width: `${overall}%` }} />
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
                      {item.status === "failed" && <AlertCircle className="size-4 text-destructive" />}
                      {item.status === "uploading" && (
                        <Loader2 className="size-4 animate-spin text-brand" />
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      {item.status === "done" && "Completed"}
                      {item.status === "uploading" && `Uploading ${item.progress}%`}
                      {item.status === "queued" && "Waiting"}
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
              <button type="button" className="h-9 rounded-lg px-3 text-sm text-ink-muted hover:bg-muted" onClick={onClose}>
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
            <button type="button" className="h-9 rounded-lg border border-hairline px-3 text-sm" onClick={onClose}>
              Cancel All
            </button>
          )}
          {phase === "done" && (
            <>
              {items.some((i) => i.status === "failed") && (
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

function PreviewOverlay({
  doc,
  folderName,
  onClose,
  onRename,
  onMove,
  onShare,
  onDownload,
  onDelete,
}: {
  doc: ClientDocument;
  folderName: string;
  onClose: () => void;
  onRename: () => void;
  onMove: () => void;
  onShare: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const [tab, setTab] = useState<"details" | "notes">("details");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [contentType, setContentType] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const kind = kindFromMime(doc.mimeType, doc.title);

  useEffect(() => {
    let revoked = false;
    let url: string | null = null;
    setLoading(true);
    setError(null);
    setObjectUrl(null);
    void downloadDocumentAction({ data: { id: doc.id } })
      .then((file) => {
        if (revoked) return;
        const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: file.contentType });
        url = URL.createObjectURL(blob);
        setObjectUrl(url);
        setContentType(file.contentType);
        setLoading(false);
      })
      .catch((e) => {
        if (revoked) return;
        setError(toActionMessage(e, "Could not open preview"));
        setLoading(false);
      });
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc.id]);

  const canPdf = kind === "pdf" || contentType.includes("pdf");
  const canImage = kind === "image" || contentType.startsWith("image/");

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink/50 p-3 sm:p-6">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl">
        <div className="flex flex-wrap items-center gap-2 border-b border-hairline px-4 py-3">
          <button type="button" onClick={onClose} className="text-xs font-medium text-brand hover:underline">
            ← Back to Documents
          </button>
          <div className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{doc.title}</div>
          <IconAction label="Share" onClick={onShare} icon={Share2} />
          <IconAction label="Rename" onClick={onRename} icon={Pencil} />
          <IconAction label="Move" onClick={onMove} icon={FolderInput} />
          <IconAction label="Download" onClick={onDownload} icon={Download} />
          <IconAction label="Delete" onClick={onDelete} icon={Trash2} danger />
          <IconAction label="Close" onClick={onClose} icon={X} />
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="grid min-h-0 flex-1 place-items-center bg-muted/30 p-4">
            {loading && <Loader2 className="size-8 animate-spin text-brand" />}
            {error && (
              <div className="max-w-sm text-center text-sm text-ink-muted">
                {error}
                <div className="mt-3">
                  <button type="button" className="text-brand underline" onClick={onDownload}>
                    Download instead
                  </button>
                </div>
              </div>
            )}
            {!loading && !error && objectUrl && canPdf && (
              <iframe title={doc.title} src={objectUrl} className="h-full min-h-[420px] w-full max-w-3xl rounded-lg bg-white" />
            )}
            {!loading && !error && objectUrl && canImage && (
              <img src={objectUrl} alt={doc.title} className="max-h-full max-w-full object-contain" />
            )}
            {!loading && !error && objectUrl && !canPdf && !canImage && (
              <div className="rounded-2xl border border-hairline bg-surface p-8 text-center">
                <TypeIcon kind={kind} className="mx-auto size-10 text-brand" />
                <div className="mt-3 text-sm font-semibold text-ink">Preview not available</div>
                <p className="mt-1 text-xs text-ink-muted">Download to open this file type on your device.</p>
                <button
                  type="button"
                  onClick={onDownload}
                  className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground"
                >
                  Download
                </button>
              </div>
            )}
          </div>

          <aside className="w-full shrink-0 border-t border-hairline lg:w-72 lg:border-l lg:border-t-0">
            <div className="flex border-b border-hairline">
              {(["details", "notes"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={cn(
                    "flex-1 py-2.5 text-xs font-semibold capitalize",
                    tab === t ? "border-b-2 border-brand text-brand" : "text-ink-muted",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="space-y-2 p-4 text-xs">
              {tab === "details" ? (
                <>
                  {[
                    ["Name", doc.title],
                    ["Type", (doc.mimeType || kind).toString()],
                    ["Size", formatBytes(doc.sizeBytes)],
                    ["Folder", folderName],
                    ["Added", doc.createdAt ? new Date(doc.createdAt).toLocaleString() : "—"],
                    ["Modified", doc.updatedAt ? new Date(doc.updatedAt).toLocaleString() : "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <span className="text-ink-muted">{k}</span>
                      <span className="max-w-[58%] break-words text-right font-medium text-ink">{v}</span>
                    </div>
                  ))}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-hairline p-4 text-center text-ink-muted">
                  Document notes are not available in the API yet. This tab is reserved for the secure notes endpoint when it ships.
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function IconAction({
  label,
  onClick,
  icon: Icon,
  danger,
}: {
  label: string;
  onClick: () => void;
  icon: typeof Download;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted",
        danger ? "text-destructive" : "text-ink-muted",
      )}
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </button>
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
