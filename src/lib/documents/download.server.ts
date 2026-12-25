import { ApiError, documentsApi } from "@/lib/api";
import { readSessionToken } from "@/lib/auth/session.server";
import { assertDownloadBytes, resolveContentType } from "@/lib/documents/preview-core";

export type AuthorizedDocumentBytes = {
  bytes: ArrayBuffer;
  contentType: string;
  filename: string;
  sizeBytes: number;
};

function requireToken(): string {
  const token = readSessionToken();
  if (!token) {
    throw new ApiError("Authentication required", 401, "UNAUTHENTICATED");
  }
  return token;
}

export async function loadAuthorizedDocumentBytes(id: string): Promise<AuthorizedDocumentBytes> {
  const token = requireToken();

  let storageKey: string | null = null;
  let title = "document";
  let declaredMime: string | null = null;
  let expectedSize: number | null = null;
  try {
    const detail = await documentsApi.get(token, id);
    storageKey = detail.data?.storageKey ?? null;
    title = detail.data?.title || title;
    declaredMime = detail.data?.mimeType ?? null;
    expectedSize = detail.data?.sizeBytes ?? null;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) throw err;
  }

  const finish = (
    bytes: ArrayBuffer,
    contentType: string,
    filename: string,
  ): AuthorizedDocumentBytes => {
    let view: Uint8Array;
    try {
      view = assertDownloadBytes(bytes, contentType, expectedSize);
    } catch (err) {
      throw new ApiError(
        err instanceof Error ? err.message : "Could not download this document.",
        502,
        "DOCUMENT_DOWNLOAD_FAILED",
      );
    }
    const resolved = resolveContentType({
      declared: contentType || declaredMime,
      title,
      filename,
      bytes: view,
    });
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return {
      bytes: copy.buffer,
      contentType: resolved,
      filename,
      sizeBytes: copy.byteLength,
    };
  };

  const listed = await documentsApi.list(token);
  const nas = listed.nas;

  if (nas && storageKey) {
    try {
      const file = await documentsApi.downloadFromNas(nas, storageKey);
      return finish(file.bytes, file.contentType, title);
    } catch (err) {
      if (err instanceof ApiError && err.code === "NAS_UNAUTHORIZED") {
        const refreshed = await documentsApi.list(token);
        if (refreshed.nas) {
          try {
            const file = await documentsApi.downloadFromNas(refreshed.nas, storageKey);
            return finish(file.bytes, file.contentType, title);
          } catch {
            // Fall through to the authenticated API proxy.
          }
        }
      }
    }
  }

  const proxied = await documentsApi.downloadViaProxy(token, id);
  return finish(proxied.bytes, proxied.contentType, proxied.filename || title);
}
