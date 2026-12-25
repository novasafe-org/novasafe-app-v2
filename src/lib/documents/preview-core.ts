import { extensionOf, mimeFromExtension } from "./upload-guards.ts";

export const PREVIEW_MAX_BYTES = 10 * 1024 * 1024;
export const TEXT_PREVIEW_MAX_CHARS = 400_000;
export const DOWNLOAD_TIMEOUT_MS = 25_000;
export const NAS_DOWNLOAD_TIMEOUT_MS = 60_000;

export type PreviewStrategy = "pdf" | "image" | "text" | "audio" | "video" | "unsupported";

export type SniffedKind =
  | "pdf"
  | "png"
  | "jpeg"
  | "gif"
  | "webp"
  | "bmp"
  | "svg"
  | "heic"
  | "zip"
  | "json"
  | "html"
  | "unknown";

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "heif", "svg"]);
const TEXT_EXTS = new Set(["txt", "md", "csv", "log", "json"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "ogg", "ogv"]);
const OFFICE_EXTS = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);
const OFFICE_MIME_MARKERS = [
  "officedocument",
  "msword",
  "ms-excel",
  "ms-powerpoint",
  "spreadsheet",
  "presentation",
];

const KNOWN_BINARY_SNIFFS = new Set<SniffedKind>([
  "pdf",
  "png",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "svg",
  "heic",
  "zip",
]);

export function looksLikeJsonBytes(bytes: Uint8Array): boolean {
  if (!bytes.length) return false;
  let i = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (
    i < bytes.length &&
    (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)
  ) {
    i += 1;
  }
  return i < bytes.length && bytes[i] === 0x7b;
}

export function looksLikeHtmlBytes(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 256))
    .trim()
    .toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html");
}

export function sniffBytes(bytes: Uint8Array): SniffedKind {
  if (bytes.length >= 4) {
    const a = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
    if (a.startsWith("%PDF")) return "pdf";
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
      return "png";
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
    if (a.startsWith("GIF8")) return "gif";
    if (a.startsWith("RIFF") && bytes.length >= 12) {
      const tag = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
      if (tag === "WEBP") return "webp";
    }
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "bmp";
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "zip";
  }
  if (bytes.length >= 12) {
    const brand = String.fromCharCode(bytes[4]!, bytes[5]!, bytes[6]!, bytes[7]!);
    if (brand === "ftyp") {
      const major = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!).toLowerCase();
      if (["heic", "heif", "mif1", "msf1"].includes(major)) return "heic";
    }
  }
  if (looksLikeHtmlBytes(bytes)) return "html";
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 256))
    .trim()
    .toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  if (looksLikeJsonBytes(bytes)) return "json";
  return "unknown";
}

export function mimeFromSniff(kind: SniffedKind): string | null {
  switch (kind) {
    case "pdf":
      return "application/pdf";
    case "png":
      return "image/png";
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "bmp":
      return "image/bmp";
    case "svg":
      return "image/svg+xml";
    case "heic":
      return "image/heic";
    case "zip":
      return "application/zip";
    case "json":
      return "application/json";
    case "html":
      return "text/html";
    default:
      return null;
  }
}

function declaredMime(value?: string | null): string {
  return (value || "").split(";")[0]!.trim().toLowerCase();
}

function isOfficeMime(mime: string): boolean {
  return OFFICE_MIME_MARKERS.some((marker) => mime.includes(marker));
}

export function resolveContentType(opts: {
  declared?: string | null;
  mimeType?: string | null;
  title?: string | null;
  filename?: string | null;
  bytes?: Uint8Array | null;
}): string {
  const sniffedKind = opts.bytes ? sniffBytes(opts.bytes) : "unknown";
  const sniffed = mimeFromSniff(sniffedKind);
  const declared = declaredMime(opts.declared || opts.mimeType);
  const name = opts.filename || opts.title || "";
  const ext = extensionOf(name);
  const extMime = ext ? mimeFromExtension(ext) : "";

  if (sniffedKind === "zip") {
    if (declared && (isOfficeMime(declared) || declared === "application/zip")) return declared;
    if (OFFICE_EXTS.has(ext) || ext === "zip") return extMime || "application/zip";
    if (declared && declared !== "application/octet-stream" && declared !== "binary/octet-stream") {
      return declared;
    }
    return "application/zip";
  }

  if (sniffedKind === "json") return declared === "text/plain" ? declared : "application/json";
  if (sniffed && sniffedKind !== "html") return sniffed;

  if (declared && declared !== "application/octet-stream" && declared !== "binary/octet-stream") {
    return declared;
  }
  if (extMime && extMime !== "application/octet-stream") return extMime;
  return declared || "application/octet-stream";
}

export function resolvePreviewStrategy(opts: {
  mimeType?: string | null;
  title?: string | null;
  filename?: string | null;
  bytes?: Uint8Array | null;
}): PreviewStrategy {
  const mime = resolveContentType(opts).toLowerCase();
  const ext = extensionOf(opts.filename || opts.title || "");
  const sniffed = opts.bytes ? sniffBytes(opts.bytes) : "unknown";

  if (sniffed === "pdf" || mime.includes("pdf") || ext === "pdf") return "pdf";
  if (
    ["png", "jpeg", "gif", "webp", "bmp", "svg", "heic"].includes(sniffed) ||
    mime.startsWith("image/") ||
    IMAGE_EXTS.has(ext)
  ) {
    return "image";
  }
  if (mime.startsWith("audio/") || AUDIO_EXTS.has(ext)) return "audio";
  if (mime.startsWith("video/") || VIDEO_EXTS.has(ext)) return "video";
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    TEXT_EXTS.has(ext) ||
    sniffed === "json"
  ) {
    return "text";
  }
  return "unsupported";
}

export function jsonErrorMessage(bytes: Uint8Array): string | null {
  if (!looksLikeJsonBytes(bytes)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      message?: unknown;
      success?: unknown;
      code?: unknown;
      error?: unknown;
    };
    if (!parsed || typeof parsed !== "object") return null;
    const hasErrorShape =
      parsed.success === false ||
      (typeof parsed.message === "string" &&
        (parsed.code != null || parsed.error != null || parsed.success === false));
    if (!hasErrorShape) return null;
    return typeof parsed.message === "string" && parsed.message.trim()
      ? parsed.message.trim()
      : "File storage returned an error.";
  } catch {
    return null;
  }
}

export function assertDownloadBytes(
  bytes: ArrayBuffer | Uint8Array,
  contentType: string,
  expectedSize?: number | null,
): Uint8Array {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!view.byteLength) {
    throw new Error("Download returned an empty file.");
  }

  const sniffed = sniffBytes(view);
  if (KNOWN_BINARY_SNIFFS.has(sniffed)) {
    if (
      expectedSize &&
      expectedSize > 0 &&
      view.byteLength + 32 < expectedSize &&
      view.byteLength < expectedSize * 0.98
    ) {
      throw new Error("Download incomplete. Please try again.");
    }
    return view;
  }

  const mime = contentType.toLowerCase();
  if (sniffed === "html" || mime.includes("text/html")) {
    throw new Error("File storage returned an unexpected response.");
  }

  const jsonMsg = jsonErrorMessage(view);
  if (jsonMsg && (mime.includes("application/json") || sniffed === "json")) {
    throw new Error("File storage returned an unexpected response.");
  }
  if (mime.includes("application/json") && sniffed === "json" && jsonMsg) {
    throw new Error("File storage returned an unexpected response.");
  }

  if (
    expectedSize &&
    expectedSize > 0 &&
    view.byteLength + 32 < expectedSize &&
    view.byteLength < expectedSize * 0.98
  ) {
    throw new Error("Download incomplete. Please try again.");
  }
  return view;
}

export function sanitizePreviewError(err: unknown, fallback: string): string {
  const raw = errorMessage(err) || fallback;
  const msg = raw.trim() || fallback;
  if (/bearer|token|authorization|storageKey|nas\.|stack|ECONN|ENOTFOUND/i.test(msg)) {
    return fallback;
  }
  if (msg.length > 180) return fallback;
  return msg;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return "";
}

export function previewFailureKind(
  message: string,
): "auth" | "missing" | "network" | "corrupt" | "generic" {
  const m = message.toLowerCase();
  if (
    m.includes("auth") ||
    m.includes("sign in") ||
    m.includes("session") ||
    m.includes("unauth") ||
    m.includes("401")
  ) {
    return "auth";
  }
  if (
    m.includes("not found") ||
    m.includes("no longer available") ||
    m.includes("deleted") ||
    m.includes("revoked")
  ) {
    return "missing";
  }
  if (
    m.includes("network") ||
    m.includes("timeout") ||
    m.includes("fetch") ||
    m.includes("connection")
  )
    return "network";
  if (
    m.includes("corrupt") ||
    m.includes("invalid") ||
    m.includes("empty") ||
    m.includes("incomplete") ||
    m.includes("decode")
  ) {
    return "corrupt";
  }
  return "generic";
}
