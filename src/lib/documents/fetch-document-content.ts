import { isSafeNasGrantUrl } from "@/lib/documents/nas-grant";
import { downloadDocumentAction } from "@/lib/documents/server-actions";
import { decodeBase64 } from "@/lib/documents/preview-bytes";
import {
  assertDownloadBytes,
  NAS_DOWNLOAD_TIMEOUT_MS,
  PREVIEW_MAX_BYTES,
  resolveContentType,
  sanitizePreviewError,
} from "@/lib/documents/preview-core";

export type FetchedDocumentContent = {
  bytes: Uint8Array;
  contentType: string;
  filename: string | null;
};

export type FetchProgress = {
  loaded: number;
  total: number | null;
};

function headerFilename(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1].replace(/"/g, ""));
  } catch {
    return match[1].replace(/"/g, "");
  }
}

async function readWithProgress(
  response: Response,
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const totalHeader = Number(response.headers.get("content-length"));
  const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null;
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    onProgress?.({ loaded: buffer.byteLength, total: total ?? buffer.byteLength });
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("Preview cancelled", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.({ loaded, total });
      }
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function parseErrorResponse(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (response.status === 401) return "Your session expired. Sign in again to continue.";
    if (body?.message) return sanitizePreviewError(body.message, "Could not open preview");
  } catch {
    // Ignore non-JSON error bodies.
  }
  if (response.status === 401) return "Your session expired. Sign in again to continue.";
  if (response.status === 403) return "You no longer have access to this document.";
  if (response.status === 404) return "This document is no longer available.";
  return "Could not open preview";
}

function nasFetchSignal(signal?: AbortSignal): AbortSignal | undefined {
  try {
    const timeout = AbortSignal.timeout(NAS_DOWNLOAD_TIMEOUT_MS);
    if (!signal) return timeout;
    if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);
    return signal;
  } catch {
    return signal;
  }
}

async function fetchViaNasGrant(
  id: string,
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal,
): Promise<FetchedDocumentContent> {
  const grantResponse = await fetch(`/api/documents/${encodeURIComponent(id)}/nas-grant`, {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!grantResponse.ok) {
    throw new Error(await parseErrorResponse(grantResponse));
  }
  const grantBody = (await grantResponse.json()) as {
    data?: { url?: string };
  };
  const nasUrl = grantBody.data?.url?.trim() ?? "";
  if (!isSafeNasGrantUrl(nasUrl)) {
    throw new Error("Could not authorize document download.");
  }

  const response = await fetch(nasUrl, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { Accept: "*/*" },
    signal: nasFetchSignal(signal),
  });
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  const raw = await readWithProgress(response, onProgress, signal);
  const contentType = response.headers.get("content-type") || "application/octet-stream";
  const bytes = assertDownloadBytes(raw, contentType);
  if (bytes.byteLength > PREVIEW_MAX_BYTES) {
    throw new Error("This file is too large to preview. Download it instead.");
  }
  const filename = headerFilename(response.headers.get("content-disposition"));
  return {
    bytes,
    contentType: resolveContentType({ declared: contentType, filename, bytes }),
    filename,
  };
}

async function fetchViaBinaryRoute(
  id: string,
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal,
): Promise<FetchedDocumentContent> {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}/content`, {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "*/*" },
    signal,
  });
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  const raw = await readWithProgress(response, onProgress, signal);
  const contentType = response.headers.get("content-type") || "application/octet-stream";
  const bytes = assertDownloadBytes(raw, contentType);
  if (bytes.byteLength > PREVIEW_MAX_BYTES) {
    throw new Error("This file is too large to preview. Download it instead.");
  }
  const filename = headerFilename(response.headers.get("content-disposition"));
  return {
    bytes,
    contentType: resolveContentType({ declared: contentType, filename, bytes }),
    filename,
  };
}

async function fetchViaServerFn(id: string): Promise<FetchedDocumentContent> {
  const file = await downloadDocumentAction({ data: { id } });
  const raw = decodeBase64(file.base64 || "");
  const declared = file.contentType || "application/octet-stream";
  const bytes = assertDownloadBytes(raw, declared);
  if (bytes.byteLength > PREVIEW_MAX_BYTES) {
    throw new Error("This file is too large to preview. Download it instead.");
  }
  return {
    bytes,
    contentType: resolveContentType({
      declared,
      filename: file.filename,
      bytes,
    }),
    filename: file.filename || null,
  };
}

export async function fetchDocumentContent(
  id: string,
  opts?: {
    onProgress?: (progress: FetchProgress) => void;
    signal?: AbortSignal;
  },
): Promise<FetchedDocumentContent> {
  const rethrowIfFatal = (err: unknown) => {
    if (opts?.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw err;
    }
    const message = sanitizePreviewError(err, "");
    if (
      /session expired|authentication required|no longer have access|no longer available|too large|unauth|sign in/i.test(
        message,
      )
    ) {
      throw err instanceof Error ? err : new Error(message);
    }
  };

  // Same-origin content avoids NAS CORS failures that can block images and other types.
  try {
    return await fetchViaBinaryRoute(id, opts?.onProgress, opts?.signal);
  } catch (err) {
    rethrowIfFatal(err);
  }

  try {
    return await fetchViaNasGrant(id, opts?.onProgress, opts?.signal);
  } catch (err) {
    rethrowIfFatal(err);
    return fetchViaServerFn(id);
  }
}
