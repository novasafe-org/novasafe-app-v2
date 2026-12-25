import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderInput,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  RotateCw,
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
  RefreshCw,
} from "lucide-react";

import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { buildLoginRedirectFor } from "@/config";
import { getClientSession } from "@/lib/auth";
import { type ClientDocument } from "@/lib/documents/server-actions";
import { fetchDocumentContent } from "@/lib/documents/fetch-document-content";
import {
  PREVIEW_MAX_BYTES,
  TEXT_PREVIEW_MAX_CHARS,
  previewFailureKind,
  resolveContentType,
  resolvePreviewStrategy,
  sanitizePreviewError,
  type PreviewStrategy,
} from "@/lib/documents/preview-core";
import { formatBytes, kindFromMime } from "@/lib/documents/upload-guards";
import { cn } from "@/lib/utils";

type PreviewPayload = {
  bytes: Uint8Array;
  contentType: string;
  objectUrl: string;
  text: string | null;
  truncated: boolean;
  strategy: PreviewStrategy;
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

let pdfjsLoader: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfjs() {
  if (!pdfjsLoader) {
    pdfjsLoader = (async () => {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })();
  }
  return pdfjsLoader;
}

function PdfPreview({
  bytes,
  objectUrl,
  page,
  scale,
  onReady,
  onError,
}: {
  bytes: Uint8Array;
  objectUrl: string;
  page: number;
  scale: number;
  onReady: (pageCount: number, pageWidth: number, pageHeight: number) => void;
  onError: (message: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void; promise: Promise<void> } | null>(null);
  const renderGateRef = useRef(Promise.resolve());
  const [useNative, setUseNative] = useState(false);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    if (useNative) return;
    let cancelled = false;
    let destroyPdf: (() => Promise<void>) | null = null;
    setRendering(true);

    const cancelActiveRender = async () => {
      const task = renderTaskRef.current;
      renderTaskRef.current = null;
      if (!task) return;
      try {
        task.cancel();
      } catch {
        // Already finished or cancelled.
      }
      try {
        await task.promise;
      } catch {
        // Cancellation rejects the render promise.
      }
    };

    const run = renderGateRef.current.then(async () => {
      await cancelActiveRender();
      if (cancelled) return;
      try {
        const pdfjs = await loadPdfjs();
        const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
        destroyPdf = () => loadingTask.destroy();
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        const safePage = Math.min(Math.max(1, page), pdf.numPages);
        const pdfPage = await pdf.getPage(safePage);
        if (cancelled) return;
        const viewport = pdfPage.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
        const renderTask = pdfPage.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (cancelled) return;
        const textHost = textRef.current;
        if (textHost) {
          textHost.replaceChildren();
          textHost.style.width = `${viewport.width}px`;
          textHost.style.height = `${viewport.height}px`;
          try {
            const textContent = await pdfPage.getTextContent();
            const layer = new pdfjs.TextLayer({
              textContentSource: textContent,
              container: textHost,
              viewport,
            });
            await layer.render();
          } catch {
            // Text selection is best-effort; canvas preview still works.
          }
        }
        const base = pdfPage.getViewport({ scale: 1 });
        onReady(pdf.numPages, base.width, base.height);
        setRendering(false);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "RenderingCancelledException" || name === "AbortException") return;
        if (name === "PasswordException") {
          onError("This PDF is password-protected and cannot be previewed here.");
          setRendering(false);
          return;
        }
        setUseNative(true);
        setRendering(false);
      }
    });
    renderGateRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return () => {
      cancelled = true;
      void cancelActiveRender();
      void destroyPdf?.();
    };
  }, [bytes, page, scale, onReady, onError, useNative]);

  if (useNative) {
    return (
      <iframe
        title="PDF preview"
        src={objectUrl}
        className="h-full min-h-[60vh] w-full rounded-sm bg-white"
      />
    );
  }

  return (
    <div className="relative grid min-h-[40vh] place-items-center">
      {rendering ? (
        <div className="absolute inset-0 grid place-items-center">
          <div className="h-[48vh] w-full max-w-xl animate-pulse rounded-xl bg-muted/70" />
          <p className="absolute bottom-4 text-xs text-ink-muted">Rendering PDF page…</p>
        </div>
      ) : null}
      <div className="relative">
        <canvas
          ref={canvasRef}
          className={cn(
            "rounded-sm bg-white shadow-[0_8px_28px_-18px_rgba(11,31,59,0.35)]",
            rendering && "opacity-0",
          )}
        />
        <div
          ref={textRef}
          className="absolute inset-0 overflow-hidden leading-none opacity-20 [&_span]:absolute [&_span]:whitespace-pre [&_span]:text-transparent [&_span]:origin-top-left"
        />
      </div>
    </div>
  );
}

function buildPayload(
  file: { bytes: Uint8Array; contentType?: string; filename?: string | null },
  doc: ClientDocument,
): PreviewPayload {
  if (!file.bytes.byteLength) throw new Error("Download returned an empty file.");
  if (file.bytes.byteLength > PREVIEW_MAX_BYTES) {
    throw new Error("This file is too large to preview. Download it instead.");
  }
  const contentType = resolveContentType({
    declared: file.contentType || doc.mimeType,
    title: doc.title,
    filename: file.filename || doc.title,
    bytes: file.bytes,
  });
  const strategy = resolvePreviewStrategy({
    mimeType: contentType,
    title: doc.title,
    filename: file.filename || doc.title,
    bytes: file.bytes,
  });
  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const blob = new Blob([copy], { type: contentType || "application/octet-stream" });
  const objectUrl = URL.createObjectURL(blob);
  let text: string | null = null;
  let truncated = false;
  if (strategy === "text") {
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(file.bytes);
    truncated = decoded.length > TEXT_PREVIEW_MAX_CHARS;
    text = truncated ? decoded.slice(0, TEXT_PREVIEW_MAX_CHARS) : decoded;
  }
  return { bytes: file.bytes, contentType, objectUrl, text, truncated, strategy };
}

function stopMedia(el: HTMLMediaElement | null) {
  if (!el) return;
  el.pause();
  el.removeAttribute("src");
  el.load();
}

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
  const inflightRef = useRef(new Map<string, Promise<PreviewPayload>>());
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const activeIdRef = useRef<string | null>(documentId);
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState("Preparing secure access…");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const [rotate, setRotate] = useState(0);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [pageCount, setPageCount] = useState(0);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [fitMode, setFitMode] = useState<"page" | "width" | "actual">("page");
  const [fullscreen, setFullscreen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  const [mediaReady, setMediaReady] = useState(false);

  const index = documents.findIndex((d) => d.id === documentId);
  const doc = index >= 0 ? documents[index]! : null;
  activeIdRef.current = documentId;
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < documents.length - 1;
  const kind = doc ? kindFromMime(doc.mimeType, doc.title) : "other";
  const uploadedBy = getClientSession()?.user.name || getClientSession()?.user.email || "You";
  const strategy = payload?.strategy ?? "unsupported";
  const canZoom = strategy === "pdf" || strategy === "image" || strategy === "text";
  const canRotate = strategy === "image";

  const resetViewState = useCallback(() => {
    setZoom(1);
    setRotate(0);
    setPage(1);
    setPageInput("1");
    setPageCount(0);
    setPageSize({ width: 0, height: 0 });
    setFitMode("page");
    setImageSize(null);
    setRenderError(null);
    setMediaReady(false);
    setProgressPct(null);
  }, []);

  const fetchPayload = useCallback(
    async (target: ClientDocument, signal?: AbortSignal, trackProgress = false) => {
      const cached = cacheRef.current.get(target.id);
      if (cached) return cached;
      const existing = inflightRef.current.get(target.id);
      if (existing) return existing;
      const pending = (async () => {
        const file = await fetchDocumentContent(target.id, {
          signal,
          onProgress: trackProgress
            ? ({ loaded, total }) => {
                if (activeIdRef.current !== target.id) return;
                if (total && total > 0) {
                  setProgressPct(Math.min(100, Math.round((loaded / total) * 100)));
                } else {
                  setProgressPct(null);
                }
                setLoadingLabel("Downloading…");
              }
            : undefined,
        });
        if (trackProgress) setLoadingLabel("Preparing preview…");
        const next = buildPayload(file, target);
        const previous = cacheRef.current.get(target.id);
        if (previous) URL.revokeObjectURL(previous.objectUrl);
        cacheRef.current.set(target.id, next);
        return next;
      })();
      inflightRef.current.set(target.id, pending);
      try {
        return await pending;
      } finally {
        inflightRef.current.delete(target.id);
      }
    },
    [],
  );

  const loadDocument = useCallback(
    async (target: ClientDocument) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;
      const cached = cacheRef.current.get(target.id);
      if (cached) {
        setPayload(cached);
        setError(null);
        setLoading(false);
        setProgressPct(100);
        return;
      }
      setLoading(true);
      setLoadingLabel("Fetching file…");
      setProgressPct(0);
      setError(null);
      setPayload(null);
      try {
        const next = await fetchPayload(target, controller.signal, true);
        if (requestId !== requestIdRef.current) return;
        setPayload(next);
        setProgressPct(100);
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(sanitizePreviewError(err, "Could not open preview"));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [fetchPayload],
  );

  useEffect(() => {
    if (!open || !doc) return;
    resetViewState();
    void loadDocument(doc);
    const neighbors = [documents[index - 1], documents[index + 1]].filter(
      Boolean,
    ) as ClientDocument[];
    for (const neighbor of neighbors) {
      if (cacheRef.current.has(neighbor.id) || inflightRef.current.has(neighbor.id)) continue;
      void fetchPayload(neighbor).catch(() => undefined);
    }
  }, [open, doc, documents, index, loadDocument, resetViewState, fetchPayload]);

  useEffect(() => {
    setPageInput(String(page));
  }, [page]);

  useEffect(() => {
    if (loading || progressPct !== 100) return;
    const timer = window.setTimeout(() => setProgressPct(null), 350);
    return () => window.clearTimeout(timer);
  }, [loading, progressPct]);

  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      abortRef.current?.abort();
      stopMedia(mediaRef.current);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "AUDIO" ||
          target.tagName === "VIDEO" ||
          target.isContentEditable)
      ) {
        return;
      }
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
    const cache = cacheRef.current;
    const inflight = inflightRef.current;
    return () => {
      abortRef.current?.abort();
      stopMedia(mediaRef.current);
      for (const item of cache.values()) URL.revokeObjectURL(item.objectUrl);
      cache.clear();
      inflight.clear();
    };
  }, []);

  const applyFit = useCallback(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const pad = 48;
    const availW = Math.max(120, host.clientWidth - pad);
    const availH = Math.max(120, host.clientHeight - pad);
    if (strategy === "pdf" && pageSize.width > 0) {
      const next =
        fitMode === "width"
          ? availW / pageSize.width
          : fitMode === "actual"
            ? 1
            : Math.min(availW / pageSize.width, availH / pageSize.height);
      setZoom(Math.max(0.25, Math.min(5, next)));
      return;
    }
    if (strategy === "image") {
      setZoom(1);
      return;
    }
    setZoom(1);
  }, [fitMode, pageSize.height, pageSize.width, strategy]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    if (!open || fitMode === "actual") return;
    applyFit();
  }, [open, fitMode, applyFit, payload, page, detailsOpen]);

  const clampZoom = (value: number) => Math.max(0.25, Math.min(5, Number(value.toFixed(3))));

  const zoomAtPoint = (clientX: number, clientY: number, nextZoom: number) => {
    const host = canvasHostRef.current;
    const clamped = clampZoom(nextZoom);
    if (!host) {
      setFitMode("actual");
      setZoom(clamped);
      return;
    }
    const rect = host.getBoundingClientRect();
    const offsetX = clientX - rect.left + host.scrollLeft;
    const offsetY = clientY - rect.top + host.scrollTop;
    const ratio = clamped / Math.max(0.001, zoomRef.current);
    setFitMode("actual");
    setZoom(clamped);
    requestAnimationFrame(() => {
      host.scrollLeft = offsetX * ratio - (clientX - rect.left);
      host.scrollTop = offsetY * ratio - (clientY - rect.top);
    });
  };

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!open || !host) return;
    const onWheel = (event: WheelEvent) => {
      if (!canZoom) return;
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY > 0 ? 0.92 : 1.08;
      zoomAtPoint(event.clientX, event.clientY, zoomRef.current * delta);
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [open, canZoom, payload, loading]);

  const handlePdfReady = useCallback((count: number, width: number, height: number) => {
    setPageCount(count);
    setPageSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  }, []);

  const handlePdfError = useCallback((message: string) => {
    setRenderError(message);
  }, []);

  const retry = () => {
    if (!doc) return;
    const cached = cacheRef.current.get(doc.id);
    if (cached) {
      URL.revokeObjectURL(cached.objectUrl);
      cacheRef.current.delete(doc.id);
    }
    void loadDocument(doc);
  };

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

  const failure = error ? previewFailureKind(error) : null;

  useEffect(() => {
    if (!open || failure !== "auth") return;
    const timer = window.setTimeout(() => {
      window.location.assign(buildLoginRedirectFor(window.location.href));
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [open, failure]);

  const detailsRows = useMemo(() => {
    if (!doc) return [];
    return [
      ["File name", doc.title],
      ["File type", payload?.contentType || doc.mimeType || kind.toUpperCase()],
      ["File size", formatBytes(doc.sizeBytes)],
      ["Folder", folderNameFor(doc)],
      ["Date added", formatDateTime(doc.createdAt)],
      ["Last modified", formatDateTime(doc.updatedAt || doc.createdAt)],
      ["Uploaded by", uploadedBy],
      ["Favourite", "Not available"],
      ...(imageSize ? ([["Dimensions", `${imageSize.w} × ${imageSize.h}`]] as const) : []),
    ] as const;
  }, [doc, folderNameFor, imageSize, kind, payload?.contentType, uploadedBy]);

  if (!open) return null;

  const imageActual = strategy === "image" && fitMode === "actual";

  return (
    <TooltipProvider delayDuration={200}>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogPortal>
          <DialogOverlay className="z-[60] bg-navy/80" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cn(
              "fixed inset-0 z-[70] flex h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] flex-col overflow-hidden rounded-none border-0 bg-surface outline-none",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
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

            <div
              className="pointer-events-none absolute inset-x-0 top-0 z-20 h-1 overflow-hidden bg-transparent"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct ?? undefined}
              aria-label="Document load progress"
            >
              {loading ? (
                progressPct != null ? (
                  <div
                    className="h-full bg-brand transition-[width] duration-150 ease-out"
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                  />
                ) : (
                  <div className="h-full w-1/3 animate-pulse bg-brand" />
                )
              ) : progressPct === 100 ? (
                <div className="h-full w-full bg-brand/80" />
              ) : null}
            </div>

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
                      {formatBytes(doc.sizeBytes)} ·{" "}
                      {relativeModified(doc.updatedAt || doc.createdAt)}
                      {index >= 0 ? ` · ${index + 1} of ${documents.length}` : ""}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 text-sm text-ink-muted">Document unavailable</div>
              )}

              <div className="flex max-w-[55vw] shrink-0 items-center overflow-x-auto no-scrollbar sm:max-w-none">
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
                <ToolbarIcon label="Favourites are not available for documents yet" disabled>
                  <Star className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon label="Share" onClick={() => doc && onShare(doc)} disabled={!doc}>
                  <Share2 className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon
                  label="Download"
                  onClick={() => doc && onDownload(doc)}
                  disabled={!doc}
                >
                  <Download className="size-4" strokeWidth={1.75} />
                </ToolbarIcon>
                <ToolbarIcon
                  label="Move to folder"
                  onClick={() => doc && onMove(doc)}
                  disabled={!doc}
                >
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
              <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#202124]">
                <div
                  ref={canvasHostRef}
                  className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto overscroll-contain p-3 sm:p-6"
                  onDoubleClick={(event) => {
                    if (!canZoom) return;
                    event.preventDefault();
                    const next = zoomRef.current > 1.15 ? 1 : Math.min(2.4, zoomRef.current * 2);
                    zoomAtPoint(event.clientX, event.clientY, next);
                  }}
                  onPointerDown={(event) => {
                    pointersRef.current.set(event.pointerId, {
                      x: event.clientX,
                      y: event.clientY,
                    });
                    if (pointersRef.current.size === 2) {
                      const pts = [...pointersRef.current.values()];
                      const distance = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
                      pinchRef.current = { distance, zoom: zoomRef.current };
                    }
                  }}
                  onPointerMove={(event) => {
                    if (!pointersRef.current.has(event.pointerId)) return;
                    pointersRef.current.set(event.pointerId, {
                      x: event.clientX,
                      y: event.clientY,
                    });
                    if (pointersRef.current.size < 2 || !pinchRef.current || !canZoom) return;
                    const pts = [...pointersRef.current.values()];
                    const distance = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
                    if (pinchRef.current.distance < 8) return;
                    const midX = (pts[0]!.x + pts[1]!.x) / 2;
                    const midY = (pts[0]!.y + pts[1]!.y) / 2;
                    zoomAtPoint(
                      midX,
                      midY,
                      pinchRef.current.zoom * (distance / pinchRef.current.distance),
                    );
                  }}
                  onPointerUp={(event) => {
                    pointersRef.current.delete(event.pointerId);
                    if (pointersRef.current.size < 2) pinchRef.current = null;
                  }}
                  onPointerCancel={(event) => {
                    pointersRef.current.delete(event.pointerId);
                    if (pointersRef.current.size < 2) pinchRef.current = null;
                  }}
                >
                  {loading && (
                    <div className="flex w-full max-w-xl flex-col items-center gap-3">
                      <div className="h-[52vh] w-full animate-pulse rounded-xl bg-white/10" />
                      <p className="text-xs text-white/70">
                        {loadingLabel}
                        {progressPct != null ? ` · ${progressPct}%` : ""}
                      </p>
                    </div>
                  )}
                  {!loading && (error || renderError) && (
                    <div className="max-w-sm text-center">
                      <p className="text-sm text-white/80">
                        {failure === "auth"
                          ? "Your session expired. Sign in again to continue."
                          : renderError || error}
                      </p>
                      <div className="mt-3 flex items-center justify-center gap-3">
                        {failure === "auth" ? (
                          <a
                            href={buildLoginRedirectFor(
                              typeof window !== "undefined" ? window.location.href : undefined,
                            )}
                            className="text-sm font-medium text-brand hover:underline"
                          >
                            Sign in again
                          </a>
                        ) : null}
                        {failure === "network" || failure === "generic" || renderError ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
                            onClick={retry}
                          >
                            <RefreshCw className="size-3.5" />
                            Retry
                          </button>
                        ) : null}
                        {doc ? (
                          <button
                            type="button"
                            className="text-sm font-medium text-brand hover:underline"
                            onClick={() => onDownload(doc)}
                          >
                            Download instead
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {!loading && !error && !renderError && payload && strategy === "pdf" && (
                    <PdfPreview
                      key={payload.objectUrl}
                      bytes={payload.bytes}
                      objectUrl={payload.objectUrl}
                      page={page}
                      scale={zoom}
                      onReady={handlePdfReady}
                      onError={handlePdfError}
                    />
                  )}
                  {!loading && !error && !renderError && payload && strategy === "image" && (
                    <img
                      key={payload.objectUrl}
                      src={payload.objectUrl}
                      alt={doc?.title ?? "Document"}
                      draggable={false}
                      className={
                        imageActual || zoom !== 1
                          ? "max-w-none select-none"
                          : "max-h-[calc(100dvh-9rem)] max-w-full select-none object-contain"
                      }
                      style={{
                        width:
                          imageSize && (imageActual || zoom !== 1) ? imageSize.w * zoom : undefined,
                        height:
                          imageSize && (imageActual || zoom !== 1) ? imageSize.h * zoom : undefined,
                        maxWidth: imageActual || zoom !== 1 ? "none" : undefined,
                        transform: `rotate(${rotate}deg)`,
                        transformOrigin: "center center",
                        transition: "width 180ms ease, height 180ms ease",
                        imageRendering: "auto",
                      }}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setImageSize({ w: img.naturalWidth, h: img.naturalHeight });
                        setRenderError(null);
                      }}
                      onError={() => {
                        const sniffedHeic =
                          payload.contentType.includes("heic") ||
                          payload.contentType.includes("heif");
                        setRenderError(
                          sniffedHeic
                            ? "This image format cannot be previewed in the browser. Download it instead."
                            : "This image could not be decoded. It may be corrupted.",
                        );
                      }}
                    />
                  )}
                  {!loading && !error && !renderError && payload && strategy === "text" && (
                    <div className="flex max-h-full w-full max-w-3xl flex-col gap-2">
                      {payload.truncated ? (
                        <p className="rounded-lg bg-surface px-3 py-2 text-xs text-ink-muted">
                          This preview shows the first part of a large text file. Download the
                          original to read the rest.
                        </p>
                      ) : null}
                      <pre
                        className="max-h-full overflow-auto rounded-xl bg-surface p-4 text-left text-xs leading-relaxed text-ink shadow-sm"
                        style={{ fontSize: `${Math.max(11, 12 * zoom)}px` }}
                      >
                        {payload.text}
                      </pre>
                    </div>
                  )}
                  {!loading && !error && !renderError && payload && strategy === "audio" && (
                    <div className="flex w-full max-w-lg flex-col items-center gap-2">
                      {!mediaReady ? (
                        <p className="text-xs text-ink-muted">Loading audio…</p>
                      ) : null}
                      <audio
                        ref={(el) => {
                          mediaRef.current = el;
                        }}
                        controls
                        src={payload.objectUrl}
                        className="w-full"
                        onLoadedMetadata={() => setMediaReady(true)}
                        onError={() => setRenderError("This audio file could not be played.")}
                      />
                    </div>
                  )}
                  {!loading && !error && !renderError && payload && strategy === "video" && (
                    <div className="flex max-h-full max-w-full flex-col items-center gap-2">
                      {!mediaReady ? (
                        <p className="text-xs text-ink-muted">Loading video…</p>
                      ) : null}
                      <video
                        ref={(el) => {
                          mediaRef.current = el;
                        }}
                        controls
                        src={payload.objectUrl}
                        className="max-h-full max-w-full rounded-lg bg-black"
                        onLoadedMetadata={() => setMediaReady(true)}
                        onWaiting={() => setMediaReady(false)}
                        onPlaying={() => setMediaReady(true)}
                        onError={() =>
                          setRenderError(
                            "This video could not be played. The codec may be unsupported.",
                          )
                        }
                      />
                    </div>
                  )}
                  {!loading && !error && !renderError && payload && strategy === "unsupported" && (
                    <div className="max-w-sm rounded-2xl bg-surface px-8 py-10 text-center shadow-sm">
                      <KindIcon kind={kind} className="mx-auto size-10 text-brand" />
                      <div className="mt-3 text-sm font-semibold text-ink">
                        Preview not available
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        This file type cannot be previewed safely in the browser. Download it to
                        open on your device.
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

                <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#2b2b2b] px-3 py-2 text-white [&_button]:text-white/80 [&_button:hover]:bg-white/10 [&_button:hover]:text-white [&_span]:text-white/80">
                  <span className="min-w-[4.5rem] text-center text-[11px] tabular-nums text-ink-muted">
                    {index >= 0 ? `${index + 1} of ${documents.length}` : "—"}
                  </span>
                  {strategy === "pdf" ? (
                    <>
                      <span className="hidden h-4 w-px bg-hairline sm:block" />
                      <ToolbarIcon
                        label="Previous page"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="size-4" />
                      </ToolbarIcon>
                      <input
                        aria-label="Page number"
                        value={pageInput}
                        onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                        onBlur={() => {
                          const next = Number(pageInput);
                          if (!Number.isFinite(next) || next < 1) {
                            setPageInput(String(page));
                            return;
                          }
                          const clamped = pageCount ? Math.min(pageCount, next) : next;
                          setPage(clamped);
                          setPageInput(String(clamped));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                        className="h-8 w-12 rounded-md border border-hairline bg-surface text-center text-[11px] tabular-nums text-ink"
                      />
                      <span className="text-[11px] tabular-nums text-ink-muted">
                        / {pageCount || "—"}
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
                  {canZoom ? (
                    <>
                      <span className="hidden h-4 w-px bg-hairline sm:block" />
                      <ToolbarIcon
                        label="Zoom out"
                        onClick={() => {
                          setFitMode("actual");
                          setZoom((z) => clampZoom(z - 0.1));
                        }}
                      >
                        <ZoomOut className="size-4" />
                      </ToolbarIcon>
                      <span className="min-w-[3rem] text-center text-[11px] tabular-nums text-ink">
                        {Math.round(zoom * 100)}%
                      </span>
                      <ToolbarIcon
                        label="Zoom in"
                        onClick={() => {
                          setFitMode("actual");
                          setZoom((z) => clampZoom(z + 0.1));
                        }}
                      >
                        <ZoomIn className="size-4" />
                      </ToolbarIcon>
                      <ToolbarIcon
                        label="Fit to page"
                        onClick={() => {
                          setFitMode("page");
                          applyFit();
                        }}
                      >
                        <Expand className="size-4" />
                      </ToolbarIcon>
                      {strategy === "pdf" ? (
                        <ToolbarIcon
                          label="Fit to width"
                          onClick={() => {
                            setFitMode("width");
                            applyFit();
                          }}
                        >
                          <Maximize2 className="size-4" />
                        </ToolbarIcon>
                      ) : null}
                      <ToolbarIcon
                        label="Actual size"
                        onClick={() => {
                          setFitMode("actual");
                          setZoom(1);
                        }}
                      >
                        <span className="text-[10px] font-semibold">1:1</span>
                      </ToolbarIcon>
                    </>
                  ) : null}
                  {canRotate ? (
                    <>
                      <ToolbarIcon
                        label="Rotate counterclockwise"
                        onClick={() => setRotate((r) => (r + 270) % 360)}
                      >
                        <RotateCcw className="size-4" />
                      </ToolbarIcon>
                      <ToolbarIcon
                        label="Rotate clockwise"
                        onClick={() => setRotate((r) => (r + 90) % 360)}
                      >
                        <RotateCw className="size-4" />
                      </ToolbarIcon>
                    </>
                  ) : null}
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

              <aside
                className={cn(
                  "flex shrink-0 flex-col border-hairline bg-surface transition-[width,transform,max-height] duration-300 ease-out",
                  detailsOpen
                    ? "max-h-[42vh] w-full border-t lg:max-h-none lg:w-[280px] lg:border-l lg:border-t-0"
                    : "max-h-0 w-0 overflow-hidden border-0 lg:max-h-none",
                )}
              >
                {detailsOpen ? (
                  <>
                    <div className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
                        Details
                      </div>
                      <button
                        type="button"
                        className="text-xs font-medium text-brand hover:underline"
                        onClick={() => setDetailsOpen(false)}
                      >
                        Hide
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto p-4">
                      <dl className="space-y-3">
                        {detailsRows.map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-[11px] font-medium text-brand">{label}</dt>
                            <dd className="mt-0.5 break-words text-sm font-medium text-ink">
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </>
                ) : null}
              </aside>
            </div>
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
