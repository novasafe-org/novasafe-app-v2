import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderInput,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  Share2,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Expand,
} from "lucide-react";

import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getClientSession } from "@/lib/auth";
import {
  downloadDocumentAction,
  toActionMessage,
  type ClientDocument,
} from "@/lib/documents/server-actions";
import { blobFromBase64, decodeBase64, isTextPreview } from "@/lib/documents/preview-bytes";
import { formatBytes, kindFromMime } from "@/lib/documents/upload-guards";
import { cn } from "@/lib/utils";

type PreviewPayload = {
  bytes: Uint8Array;
  contentType: string;
  objectUrl: string;
  text: string | null;
};

type DocumentPreviewModalProps = {
  open: boolean;
  documents: ClientDocument[];
  documentId: string | null;
  folderNameFor: (doc: ClientDocument) => string;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onRename: (doc: ClientDocument) => void;
  onMove: (doc: ClientDocument) => void;
  onShare: (doc: ClientDocument) => void;
  onDownload: (doc: ClientDocument) => void;
  onDelete: (doc: ClientDocument) => Promise<void>;
};

function relativeModified(iso?: string) {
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

function formatDateTime(iso?: string) {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  return new Date(ts).toLocaleString();
}

function KindIcon({
  kind,
  className,
}: {
  kind: ReturnType<typeof kindFromMime>;
  className?: string;
}) {
  if (kind === "image") return <ImageIcon className={className} strokeWidth={1.75} />;
  if (kind === "sheet") return <FileSpreadsheet className={className} strokeWidth={1.75} />;
  return <FileText className={className} strokeWidth={1.75} />;
}

function ToolbarIcon({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          className={cn(
            "inline-flex size-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-muted hover:text-ink disabled:pointer-events-none disabled:opacity-35",
            danger && "hover:bg-destructive/10 hover:text-destructive",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="z-[80]">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

function PdfCanvas({
  bytes,
  page,
  scale,
  onReady,
}: {
  bytes: Uint8Array;
  page: number;
  scale: number;
  onReady: (pageCount: number, pageWidth: number, pageHeight: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    void (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        if (cancelled) return;
        const safePage = Math.min(Math.max(1, page), doc.numPages);
        const pdfPage = await doc.getPage(safePage);
        if (cancelled) return;
        const viewport = pdfPage.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
        if (cancelled) return;
        const base = pdfPage.getViewport({ scale: 1 });
        onReady(doc.numPages, base.width, base.height);
      } catch (err) {
        if (!cancelled) setError(toActionMessage(err, "Could not render this PDF"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bytes, page, scale, onReady]);

  if (error) {
    return <p className="px-4 text-center text-sm text-ink-muted">{error}</p>;
  }

  return (
    <canvas
      ref={canvasRef}
      className="max-h-full max-w-full rounded-sm bg-white shadow-[0_8px_28px_-18px_rgba(11,31,59,0.35)]"
    />
  );
}

/**
 * Reusable Drive-style document preview. Opens over the Documents workspace;
 * never navigates to a separate route.
 */
export function DocumentPreviewModal({
  open,
  documents,
  documentId,
  folderNameFor,
  onClose,
  onNavigate,
  onRename,
  onMove,
  onShare,
  onDownload,
  onDelete,
}: DocumentPreviewModalProps) {
  const cacheRef = useRef(new Map<string, PreviewPayload>());
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"details" | "notes">("details");
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [fit, setFit] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const index = documents.findIndex((d) => d.id === documentId);
  const doc = index >= 0 ? documents[index]! : null;
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < documents.length - 1;
  const kind = doc ? kindFromMime(doc.mimeType, doc.title) : "other";
  const uploadedBy = getClientSession()?.user.name || getClientSession()?.user.email || "You";

  const isPdf = Boolean(
    doc && (kind === "pdf" || payload?.contentType.toLowerCase().includes("pdf")),
  );
  const isImage = Boolean(
    doc && (kind === "image" || payload?.contentType.toLowerCase().startsWith("image/")),
  );
  const isText = Boolean(
    doc && payload && isTextPreview(payload.contentType, doc.title),
  );

  const resetViewState = useCallback(() => {
    setZoom(1);
    setPage(1);
    setPageCount(0);
    setPageSize({ width: 0, height: 0 });
    setFit(true);
  }, []);

  const loadDocument = useCallback(async (id: string) => {
    const cached = cacheRef.current.get(id);
    if (cached) {
      setPayload(cached);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    setPayload(null);
    try {
      const file = await downloadDocumentAction({ data: { id } });
      const bytes = decodeBase64(file.base64);
      const blob = blobFromBase64(file.base64, file.contentType);
      const objectUrl = URL.createObjectURL(blob);
      let text: string | null = null;
      if (isTextPreview(file.contentType, file.filename || "")) {
        text = new TextDecoder().decode(bytes);
      }
      const next: PreviewPayload = {
        bytes,
        contentType: file.contentType,
        objectUrl,
        text,
      };
      cacheRef.current.set(id, next);
      setPayload(next);
    } catch (err) {
      setError(toActionMessage(err, "Could not open preview"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !doc) return;
    resetViewState();
    setTab("details");
    void loadDocument(doc.id);
    const prev = hasPrev ? documents[index - 1] : null;
    const next = hasNext ? documents[index + 1] : null;
    for (const neighbor of [prev, next]) {
      if (!neighbor || cacheRef.current.has(neighbor.id)) continue;
      void downloadDocumentAction({ data: { id: neighbor.id } })
        .then((file) => {
          if (cacheRef.current.has(neighbor.id)) return;
          const bytes = decodeBase64(file.base64);
          const blob = blobFromBase64(file.base64, file.contentType);
          const objectUrl = URL.createObjectURL(blob);
          let text: string | null = null;
          if (isTextPreview(file.contentType, file.filename || neighbor.title)) {
            text = new TextDecoder().decode(bytes);
          }
          cacheRef.current.set(neighbor.id, {
            bytes,
            contentType: file.contentType,
            objectUrl,
            text,
          });
        })
        .catch(() => {
          // Prefetch failures are silent; the target document still loads on navigate.
        });
    }
  }, [open, doc?.id, documents, hasPrev, hasNext, index, loadDocument, resetViewState, doc]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (deleteOpen) return;
      if (event.key === "Escape") {
        if (document.fullscreenElement) {
          void document.exitFullscreen();
          return;
        }
        onClose();
        return;
      }
      if (event.key === "ArrowLeft" && hasPrev) {
        event.preventDefault();
        onNavigate(documents[index - 1]!.id);
      }
      if (event.key === "ArrowRight" && hasNext) {
        event.preventDefault();
        onNavigate(documents[index + 1]!.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, deleteOpen, hasPrev, hasNext, documents, index, onClose, onNavigate]);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    return () => {
      for (const item of cacheRef.current.values()) {
        URL.revokeObjectURL(item.objectUrl);
      }
      cacheRef.current.clear();
    };
  }, []);

  const applyFit = useCallback(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const pad = 48;
    const availW = Math.max(120, host.clientWidth - pad);
    const availH = Math.max(120, host.clientHeight - pad);
    if (isPdf && pageSize.width > 0) {
      const next = Math.min(availW / pageSize.width, availH / pageSize.height);
      setZoom(Math.max(0.4, Math.min(3, next)));
      setFit(true);
      return;
    }
    setZoom(1);
    setFit(true);
  }, [isPdf, pageSize.height, pageSize.width]);

  useEffect(() => {
    if (!open || !fit) return;
    applyFit();
  }, [open, fit, applyFit, payload, page, detailsOpen]);

  const zoomPct = Math.round(zoom * 100);

  const handlePdfReady = useCallback((count: number, width: number, height: number) => {
    setPageCount(count);
    setPageSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  }, []);

  const confirmDelete = async () => {
    if (!doc) return;
    setDeleting(true);
    try {
      await onDelete(doc);
      setDeleteOpen(false);
    } catch {
      // Parent already toasts the failure.
    } finally {
      setDeleting(false);
    }
  };

  const toggleFullscreen = async () => {
    const host = canvasHostRef.current;
    if (!host) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await host.requestFullscreen();
  };

  const detailsRows = useMemo(() => {
    if (!doc) return [];
    return [
      ["File name", doc.title],
      ["File type", doc.mimeType || kind.toUpperCase()],
      ["File size", formatBytes(doc.sizeBytes)],
      ["Folder", folderNameFor(doc)],
      ["Date added", formatDateTime(doc.createdAt)],
      ["Last modified", formatDateTime(doc.updatedAt || doc.createdAt)],
      ["Uploaded by", uploadedBy],
      ["Description", "—"],
    ] as const;
  }, [doc, folderNameFor, kind, uploadedBy]);

  if (!open) return null;

  return (
    <TooltipProvider delayDuration={200}>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogPortal>
          <DialogOverlay className="z-[60] bg-navy/35 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cn(
              "fixed left-1/2 top-1/2 z-[70] flex h-[min(92vh,920px)] w-[min(96vw,1280px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-[0_24px_64px_-28px_rgba(11,31,59,0.45)] outline-none",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
            )}
            onPointerDownOutside={(e) => {
              if (deleteOpen) e.preventDefault();
            }}
            onInteractOutside={(e) => {
              if (deleteOpen) e.preventDefault();
            }}
          >
            <DialogPrimitive.Title className="sr-only">
              {doc ? `Preview ${doc.title}` : "Document preview"}
            </DialogPrimitive.Title>

            {/* Toolbar */}
            <header className="flex h-14 shrink-0 items-center gap-2 border-b border-hairline px-2 sm:px-3">
              <ToolbarIcon label="Back to documents" onClick={onClose}>
                <ArrowLeft className="size-4" strokeWidth={1.75} />
              </ToolbarIcon>
              {doc ? (
                <>
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-lg",
                      kind === "pdf"
                        ? "bg-rose-500/12 text-rose-600"
                        : kind === "image"
                          ? "bg-sky-500/12 text-sky-600"
                          : "bg-accent text-brand",
                    )}
                  >
                    <KindIcon kind={kind} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-ink">{doc.title}</div>
                    <div className="truncate text-[11px] text-ink-muted">
                      {formatBytes(doc.sizeBytes)} · {relativeModified(doc.updatedAt || doc.createdAt)}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 text-sm text-ink-muted">Document unavailable</div>
              )}

              <div className="flex shrink-0 items-center">
                <ToolbarIcon label="Favourites are not available for documents yet" disabled>
                  <Star className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Share" onClick={() => doc && onShare(doc)} disabled={!doc}>
                  <Share2 className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Download" onClick={() => doc && onDownload(doc)} disabled={!doc}>
                  <Download className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Move to folder" onClick={() => doc && onMove(doc)} disabled={!doc}>
                  <FolderInput className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Rename" onClick={() => doc && onRename(doc)} disabled={!doc}>
                  <Pencil className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon
                  label="Delete"
                  danger
                  disabled={!doc}
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon
                  label={detailsOpen ? "Hide details" : "Show details"}
                  onClick={() => setDetailsOpen((v) => !v)}
                >
                  <Expand className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Close" onClick={onClose}>
                  <X className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
              </div>
            </header>

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              {/* Preview canvas */}
              <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#eef2f6]">
                <button
                  type="button"
                  aria-label="Previous document"
                  disabled={!hasPrev}
                  onClick={() => hasPrev && onNavigate(documents[index - 1]!.id)}
                  className="absolute left-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/95 text-ink shadow-float disabled:opacity-30 md:inline-flex"
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next document"
                  disabled={!hasNext}
                  onClick={() => hasNext && onNavigate(documents[index + 1]!.id)}
                  className="absolute right-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/95 text-ink shadow-float disabled:opacity-30 md:inline-flex"
                >
                  <ChevronRight className="size-5" />
                </button>

                <div
                  ref={canvasHostRef}
                  className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-6"
                >
                  {loading && (
                    <div className="flex w-full max-w-xl flex-col gap-3">
                      <div className="h-[52vh] animate-pulse rounded-xl bg-muted/80" />
                      <div className="mx-auto h-8 w-48 animate-pulse rounded-lg bg-muted/70" />
                    </div>
                  )}
                  {!loading && error && (
                    <div className="max-w-sm text-center">
                      <p className="text-sm text-ink-muted">{error}</p>
                      {doc ? (
                        <button
                          type="button"
                          className="mt-3 text-sm font-medium text-brand hover:underline"
                          onClick={() => onDownload(doc)}
                        >
                          Download instead
                        </button>
                      ) : null}
                    </div>
                  )}
                  {!loading && !error && payload && isPdf && (
                    <PdfCanvas
                      bytes={payload.bytes}
                      page={page}
                      scale={zoom}
                      onReady={handlePdfReady}
                    />
                  )}
                  {!loading && !error && payload && isImage && !isPdf && (
                    <img
                      src={payload.objectUrl}
                      alt={doc?.title ?? "Document"}
                      className="max-h-full max-w-full object-contain"
                      style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                    />
                  )}
                  {!loading && !error && payload && isText && !isPdf && !isImage && (
                    <pre
                      className="max-h-full w-full max-w-3xl overflow-auto rounded-xl bg-surface p-4 text-left text-xs leading-relaxed text-ink shadow-sm"
                      style={{ fontSize: `${Math.max(11, 12 * zoom)}px` }}
                    >
                      {payload.text}
                    </pre>
                  )}
                  {!loading && !error && payload && !isPdf && !isImage && !isText && (
                    <div className="max-w-sm rounded-2xl bg-surface px-8 py-10 text-center shadow-sm">
                      <KindIcon kind={kind} className="mx-auto size-10 text-brand" />
                      <div className="mt-3 text-sm font-semibold text-ink">Preview not available</div>
                      <p className="mt-1 text-xs text-ink-muted">
                        Download this file to open it on your device.
                      </p>
                      {doc ? (
                        <button
                          type="button"
                          onClick={() => onDownload(doc)}
                          className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground"
                        >
                          Download
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Viewer controls */}
                <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-hairline/70 bg-surface/80 px-3 py-2">
                  <div className="flex items-center gap-1 md:hidden">
                    <ToolbarIcon
                      label="Previous document"
                      disabled={!hasPrev}
                      onClick={() => hasPrev && onNavigate(documents[index - 1]!.id)}
                    >
                      <ChevronLeft className="size-4" />
                    </ToolbarIcon>
                    <ToolbarIcon
                      label="Next document"
                      disabled={!hasNext}
                      onClick={() => hasNext && onNavigate(documents[index + 1]!.id)}
                    >
                      <ChevronRight className="size-4" />
                    </ToolbarIcon>
                  </div>
                  <span className="min-w-[4.5rem] text-center text-[11px] tabular-nums text-ink-muted">
                    {index >= 0 ? `${index + 1} of ${documents.length}` : "—"}
                  </span>
                  {isPdf ? (
                    <>
                      <span className="hidden h-4 w-px bg-hairline sm:block" />
                      <ToolbarIcon
                        label="Previous page"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="size-4" />
                      </ToolbarIcon>
                      <span className="min-w-[4.5rem] text-center text-[11px] tabular-nums text-ink">
                        {pageCount ? `${page} / ${pageCount}` : "—"}
                      </span>
                      <ToolbarIcon
                        label="Next page"
                        disabled={!pageCount || page >= pageCount}
                        onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                      >
                        <ChevronRight className="size-4" />
                      </ToolbarIcon>
                    </>
                  ) : null}
                  <span className="hidden h-4 w-px bg-hairline sm:block" />
                  <ToolbarIcon
                    label="Zoom out"
                    onClick={() => {
                      setFit(false);
                      setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))));
                    }}
                  >
                    <ZoomOut className="size-4" />
                  </ToolbarIcon>
                  <span className="min-w-[3rem] text-center text-[11px] tabular-nums text-ink">
                    {zoomPct}%
                  </span>
                  <ToolbarIcon
                    label="Zoom in"
                    onClick={() => {
                      setFit(false);
                      setZoom((z) => Math.min(3, Number((z + 0.1).toFixed(2))));
                    }}
                  >
                    <ZoomIn className="size-4" />
                  </ToolbarIcon>
                  <ToolbarIcon
                    label="Fit to screen"
                    onClick={() => {
                      setFit(true);
                      applyFit();
                    }}
                  >
                    <Expand className="size-4" />
                  </ToolbarIcon>
                  <ToolbarIcon
                    label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
                    onClick={() => void toggleFullscreen()}
                  >
                    {fullscreen ? (
                      <Minimize2 className="size-4" />
                    ) : (
                      <Maximize2 className="size-4" />
                    )}
                  </ToolbarIcon>
                </div>
              </div>

              {detailsOpen ? (
                <aside className="flex w-full shrink-0 flex-col border-t border-hairline bg-surface lg:w-[280px] lg:border-l lg:border-t-0">
                  <div className="flex border-b border-hairline">
                    {(["details", "notes"] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTab(key)}
                        className={cn(
                          "flex-1 py-2.5 text-xs font-semibold capitalize",
                          tab === key
                            ? "border-b-2 border-brand text-brand"
                            : "text-ink-muted hover:text-ink",
                        )}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    {tab === "details" ? (
                      <dl className="space-y-3">
                        {detailsRows.map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-[11px] text-ink-faint">{label}</dt>
                            <dd className="mt-0.5 break-words text-sm font-medium text-ink">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-sm leading-relaxed text-ink-muted">
                        Notes are not available for documents yet.
                      </p>
                    )}
                  </div>
                </aside>
              ) : null}
            </div>

            {!doc && !loading ? (
              <div className="absolute inset-0 grid place-items-center bg-surface/80">
                <Loader2 className="size-6 animate-spin text-brand" />
              </div>
            ) : null}
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>

      {deleteOpen ? (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-navy/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="doc-delete-title"
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5 shadow-float"
          >
            <h2 id="doc-delete-title" className="text-base font-semibold text-ink">
              Delete this document?
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              {doc
                ? `"${doc.title}" will be removed from your documents. This cannot be undone.`
                : "This document will be removed."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteOpen(false)}
                className="h-9 rounded-lg px-3 text-sm text-ink-muted hover:bg-muted disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="h-9 rounded-lg bg-destructive px-3 text-sm font-medium text-destructive-foreground disabled:opacity-40"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </TooltipProvider>
  );
}
