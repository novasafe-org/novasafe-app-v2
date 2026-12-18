/** Matches core documents multer default / mobile DocumentUploadGuards. */
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_MAX_SIZE_LABEL = "10 MB";

export const DOCUMENT_ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "heic",
  "bmp",
  "txt",
  "md",
  "csv",
  "log",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "zip",
]);

const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "mov",
  "m4v",
  "avi",
  "mkv",
  "webm",
  "wmv",
  "flv",
  "3gp",
  "mpeg",
  "mpg",
]);

export function extensionOf(filename: string): string {
  const i = filename.lastIndexOf(".");
  if (i < 0) return "";
  return filename.slice(i + 1).toLowerCase();
}

export function mimeFromExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case "pdf":
      return "application/pdf";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "heic":
      return "image/heic";
    case "bmp":
      return "image/bmp";
    case "txt":
    case "log":
      return "text/plain";
    case "md":
      return "text/markdown";
    case "csv":
      return "text/csv";
    case "doc":
      return "application/msword";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "xls":
      return "application/vnd.ms-excel";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "zip":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}

export function validateDocumentFile(file: {
  name: string;
  size: number;
}): string | null {
  if (!file.size) return "Could not read that file. Try another one.";
  const ext = extensionOf(file.name);
  if (VIDEO_EXTENSIONS.has(ext)) {
    return "Video files can't be uploaded. Please choose a document, image, or PDF.";
  }
  if (!DOCUMENT_ALLOWED_EXTENSIONS.has(ext)) {
    return "Only document files are supported — PDF, images, text, Word, Excel, or ZIP.";
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    return `This file is too large. Maximum size is ${DOCUMENT_MAX_SIZE_LABEL}.`;
  }
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function kindFromMime(mime: string | null | undefined, title?: string): "pdf" | "image" | "doc" | "sheet" | "other" {
  const m = (mime || "").toLowerCase();
  const ext = title ? extensionOf(title) : "";
  if (m.includes("pdf") || ext === "pdf") return "pdf";
  if (m.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic", "bmp"].includes(ext)) {
    return "image";
  }
  if (m.includes("sheet") || m.includes("excel") || ["xls", "xlsx", "csv"].includes(ext)) {
    return "sheet";
  }
  if (
    m.includes("word") ||
    m.includes("document") ||
    ["doc", "docx", "txt", "md"].includes(ext)
  ) {
    return "doc";
  }
  return "other";
}
