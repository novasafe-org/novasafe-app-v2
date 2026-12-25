import { apiFetch, ApiError, type RequestOptions } from "../http";
import { appConfig } from "@/config";
import {
  assertDownloadBytes,
  DOWNLOAD_TIMEOUT_MS,
  NAS_DOWNLOAD_TIMEOUT_MS,
} from "@/lib/documents/preview-core";

function downloadSignal(timeoutMs = DOWNLOAD_TIMEOUT_MS): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(timeoutMs);
  } catch {
    return undefined;
  }
}

function mapDownloadNetworkError(err: unknown, fallback: string): never {
  if (err instanceof ApiError) throw err;
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") {
    throw new ApiError(
      "Download timed out. Check your connection and try again.",
      504,
      "DOCUMENT_DOWNLOAD_TIMEOUT",
    );
  }
  throw new ApiError(fallback, 502, "DOCUMENT_NETWORK_ERROR");
}

/**
 * Same core documents module mobile uses (`/mobile/documents` and `/api/v1/documents`
 * are identical Express routers). Web prefers `/api/v1` to match other app-v2 clients.
 */
const PREFIX = "/api/v1/documents";

export type DocumentRecord = {
  id: string;
  title: string;
  mimeType: string | null;
  sizeBytes: number;
  storageKey: string | null;
  checksum: string | null;
  folderId: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type DocumentFolderRecord = {
  id: string;
  name: string;
  color?: string | null;
  parentId?: string | null;
  relativePath?: string;
  createdAt?: string;
  updatedAt?: string;
};

/** NAS credentials returned on list — keep server-side only; never send to the browser. */
export type NasAuthInfo = {
  baseUrl: string;
  accessToken: string;
};

type ListEnvelope<T> = {
  success: boolean;
  data: T[];
  source?: string;
  nas?: NasAuthInfo | null;
};

type ItemEnvelope<T> = { success: boolean; data: T; source?: string };

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const cleanBase = appConfig.urls.api.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${cleanBase}${cleanPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function normalizeNas(raw: unknown): NasAuthInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const baseUrl = String(o.baseUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  const accessToken = String(o.accessToken ?? "").trim();
  if (!baseUrl || !accessToken) return null;
  return { baseUrl, accessToken };
}

export const documentsApi = {
  async list(
    token: string,
    opts?: { folderId?: string; onlyUnfiled?: boolean; limit?: number; offset?: number },
  ): Promise<{ documents: DocumentRecord[]; nas: NasAuthInfo | null }> {
    const res = await apiFetch<ListEnvelope<DocumentRecord>>(PREFIX, {
      method: "GET",
      token,
      query: {
        ...(opts?.folderId ? { folderId: opts.folderId } : {}),
        ...(opts?.onlyUnfiled ? { onlyUnfiled: "true" } : {}),
        ...(opts?.limit != null ? { limit: opts.limit } : {}),
        ...(opts?.offset != null ? { offset: opts.offset } : {}),
      },
    });
    return {
      documents: res.data ?? [],
      nas: normalizeNas(res.nas),
    };
  },

  get(token: string, id: string) {
    return apiFetch<ItemEnvelope<DocumentRecord>>(`${PREFIX}/${id}`, {
      method: "GET",
      token,
    });
  },

  /** Short-lived signed NAS URL. Response must never include nas.accessToken. */
  getNasGrant(token: string, id: string) {
    return apiFetch<{
      success: boolean;
      data: { url: string; expiresAt: string; expiresIn?: number };
    }>(`${PREFIX}/${id}/nas-grant`, {
      method: "GET",
      token,
    });
  },

  /** Mobile uses PUT; backend also accepts PATCH. Prefer PUT for parity. */
  update(token: string, id: string, patch: { title?: string; folderId?: string | null }) {
    return apiFetch<ItemEnvelope<DocumentRecord>>(`${PREFIX}/${id}`, {
      method: "PUT",
      token,
      body: patch,
    });
  },

  remove(token: string, id: string) {
    return apiFetch<{ success: boolean }>(`${PREFIX}/${id}`, {
      method: "DELETE",
      token,
    });
  },

  listFolders(token: string, opts?: { parentId?: string | null; all?: boolean }) {
    return apiFetch<{ success: boolean; data: DocumentFolderRecord[] }>(`${PREFIX}/folders`, {
      method: "GET",
      token,
      query: {
        ...(opts?.all ? { all: "true" } : {}),
        ...(!opts?.all && opts?.parentId ? { parentId: opts.parentId } : {}),
      },
    });
  },

  createFolder(
    token: string,
    payload: { name: string; color?: string | null; parentId?: string | null },
  ) {
    return apiFetch<ItemEnvelope<DocumentFolderRecord>>(`${PREFIX}/folders`, {
      method: "POST",
      token,
      body: payload,
    });
  },

  renameFolder(token: string, id: string, name: string) {
    return apiFetch<ItemEnvelope<DocumentFolderRecord>>(`${PREFIX}/folders/${id}`, {
      method: "PATCH",
      token,
      body: { name },
    });
  },

  deleteFolder(token: string, id: string) {
    return apiFetch<{ success: boolean }>(`${PREFIX}/folders/${id}`, {
      method: "DELETE",
      token,
    });
  },

  /**
   * Multipart upload → core stores file on NAS under user documents path.
   * Same contract as mobile `POST /mobile/documents/upload`.
   */
  async upload(
    token: string,
    args: {
      file: Blob;
      filename: string;
      mimeType: string;
      title?: string;
      folderId?: string | null;
    },
  ): Promise<DocumentRecord> {
    const form = new FormData();
    form.append("file", args.file, args.filename);
    form.append("mimeType", args.mimeType);
    if (args.title) form.append("title", args.title);
    if (args.folderId) form.append("folderId", args.folderId);

    const response = await fetch(buildUrl(`${PREFIX}/upload`), {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        "X-Source": appConfig.surface,
        "X-Client-Source": appConfig.surface,
        "X-Client-Platform": "web-ssr",
      },
      body: form,
    });

    const body = await parseJson(response);
    if (!response.ok) {
      const errorBody =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as { message?: string; code?: string })
          : null;
      throw new ApiError(
        errorBody?.message || `Upload failed (${response.status})`,
        response.status,
        errorBody?.code,
        errorBody ?? null,
      );
    }
    const data = (body as ItemEnvelope<DocumentRecord> | null)?.data;
    if (!data) {
      throw new ApiError("Upload succeeded but no document was returned", 500);
    }
    return data;
  },

  /**
   * Direct NAS download (mobile parity). Never expose nas.accessToken to the browser.
   */
  async downloadFromNas(
    nas: NasAuthInfo,
    storageKey: string,
  ): Promise<{ bytes: ArrayBuffer; contentType: string }> {
    const key = storageKey.trim();
    if (!key) {
      throw new ApiError(
        "This document has no storage location.",
        400,
        "DOCUMENT_STORAGE_KEY_MISSING",
      );
    }
    const url = `${nas.baseUrl}/files/download/${encodeURIComponent(key)}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "*/*",
          Authorization: `Bearer ${nas.accessToken}`,
        },
        signal: downloadSignal(NAS_DOWNLOAD_TIMEOUT_MS),
      });
    } catch (err) {
      mapDownloadNetworkError(err, "Could not download this document. Please try again.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(
        "Could not authorize document download. Please refresh and try again.",
        response.status,
        "NAS_UNAUTHORIZED",
      );
    }
    if (response.status === 404) {
      throw new ApiError("This document is no longer available.", 404, "DOCUMENT_NOT_FOUND");
    }
    if (!response.ok) {
      throw new ApiError(
        "Could not download this document. Please try again.",
        response.status,
        "NAS_DOWNLOAD_FAILED",
      );
    }
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    const bytes = await response.arrayBuffer();
    try {
      assertDownloadBytes(bytes, contentType);
    } catch (err) {
      throw new ApiError(
        err instanceof Error ? err.message : "Could not download this document. Please try again.",
        502,
        "NAS_DOWNLOAD_FAILED",
      );
    }
    return { bytes, contentType };
  },

  /** Mobile-api proxy fallback (same as mobile allowProxyFallback). */
  async downloadViaProxy(
    token: string,
    id: string,
  ): Promise<{
    bytes: ArrayBuffer;
    contentType: string;
    filename: string | null;
  }> {
    let response: Response;
    try {
      response = await fetch(buildUrl(`${PREFIX}/${id}/download`), {
        method: "GET",
        headers: {
          Accept: "*/*",
          Authorization: `Bearer ${token}`,
          "X-Source": appConfig.surface,
          "X-Client-Source": appConfig.surface,
          "X-Client-Platform": "web-ssr",
        },
        signal: downloadSignal(),
      });
    } catch (err) {
      mapDownloadNetworkError(err, "Could not download this document. Please try again.");
    }
    if (!response.ok) {
      const body = await parseJson(response);
      const errorBody =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as { message?: string; code?: string })
          : null;
      throw new ApiError(
        errorBody?.message || `Download failed (${response.status})`,
        response.status,
        errorBody?.code,
        errorBody ?? null,
      );
    }
    const disposition = response.headers.get("content-disposition");
    const match = disposition?.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
    const filename = match?.[1] ? decodeURIComponent(match[1].replace(/"/g, "")) : null;
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    const bytes = await response.arrayBuffer();
    try {
      assertDownloadBytes(bytes, contentType);
    } catch (err) {
      throw new ApiError(
        err instanceof Error ? err.message : `Download failed (${response.status})`,
        502,
        "DOCUMENT_DOWNLOAD_FAILED",
      );
    }
    return { bytes, contentType, filename };
  },
};

export type DocumentsApi = typeof documentsApi;
