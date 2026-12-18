import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ApiError,
  documentsApi,
  type DocumentFolderRecord,
  type DocumentRecord,
} from "@/lib/api";
import { readSessionToken } from "@/lib/auth/session.server";
import {
  DOCUMENT_MAX_BYTES,
  extensionOf,
  mimeFromExtension,
  validateDocumentFile,
} from "@/lib/documents/upload-guards";

function requireToken(): string {
  const token = readSessionToken();
  if (!token) {
    throw new ApiError("Authentication required", 401, "UNAUTHENTICATED");
  }
  return token;
}

/** Safe user-facing errors — never surface tokens, storage keys, or stack traces. */
export function toActionMessage(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof ApiError) {
    const msg = (err.message || fallback).trim();
    if (/bearer|token|authorization|storageKey|nas\./i.test(msg)) {
      return fallback;
    }
    return msg || fallback;
  }
  if (err instanceof Error && err.message) {
    const msg = err.message.trim();
    if (/bearer|token|authorization|storageKey|ECONN|ENOTFOUND|stack/i.test(msg)) {
      return fallback;
    }
    return msg;
  }
  return fallback;
}

/** Client-safe document shape — no storageKey/checksum/nas secrets. */
export type ClientDocument = {
  id: string;
  title: string;
  mimeType: string | null;
  sizeBytes: number;
  folderId: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type ClientFolder = DocumentFolderRecord;

export type DocumentsListResult = {
  documents: ClientDocument[];
  folders: ClientFolder[];
};

function toClientDoc(doc: DocumentRecord): ClientDocument {
  return {
    id: doc.id,
    title: doc.title,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    folderId: doc.folderId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const listDocumentsWorkspaceAction = createServerFn({ method: "GET" }).handler(
  async (): Promise<DocumentsListResult> => {
    const token = requireToken();
    const [listed, foldersRes] = await Promise.all([
      documentsApi.list(token),
      documentsApi.listFolders(token, { all: true }),
    ]);
    // Intentionally drop `nas` — accessToken must never reach the browser.
    return {
      documents: (listed.documents ?? []).map(toClientDoc),
      folders: foldersRes.data ?? [],
    };
  },
);

export const listDocumentsInFolderAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        folderId: z.string().nullable().optional(),
        onlyUnfiled: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<ClientDocument[]> => {
    const token = requireToken();
    const listed = await documentsApi.list(token, {
      folderId: data.folderId ?? undefined,
      onlyUnfiled: data.onlyUnfiled,
    });
    return (listed.documents ?? []).map(toClientDoc);
  });

export const createDocumentFolderAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(80),
        color: z.string().nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<ClientFolder> => {
    const token = requireToken();
    const res = await documentsApi.createFolder(token, {
      name: data.name,
      color: data.color ?? undefined,
    });
    return res.data;
  });

export const renameDocumentFolderAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data }): Promise<ClientFolder> => {
    const token = requireToken();
    const res = await documentsApi.renameFolder(token, data.id, data.name);
    return res.data;
  });

export const deleteDocumentFolderAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data }): Promise<void> => {
    const token = requireToken();
    await documentsApi.deleteFolder(token, data.id);
  });

export const renameDocumentAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().min(1), title: z.string().trim().min(1).max(200) }).parse(input),
  )
  .handler(async ({ data }): Promise<ClientDocument> => {
    const token = requireToken();
    const res = await documentsApi.update(token, data.id, { title: data.title });
    return toClientDoc(res.data);
  });

export const moveDocumentAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().min(1),
        folderId: z.string().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<ClientDocument> => {
    const token = requireToken();
    const res = await documentsApi.update(token, data.id, { folderId: data.folderId });
    return toClientDoc(res.data);
  });

export const deleteDocumentAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data }): Promise<void> => {
    const token = requireToken();
    await documentsApi.remove(token, data.id);
  });

/**
 * Upload one file (base64 through server fn so session cookie stays HttpOnly).
 * Validates type/size like mobile DocumentUploadGuards before hitting NAS upload.
 */
export const uploadDocumentAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        filename: z.string().min(1).max(255),
        mimeType: z.string().optional(),
        title: z.string().max(200).optional(),
        folderId: z.string().nullable().optional(),
        base64: z.string().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<ClientDocument> => {
    const token = requireToken();
    const approxBytes = Math.floor((data.base64.length * 3) / 4);
    if (approxBytes > DOCUMENT_MAX_BYTES + 1024) {
      throw new ApiError(
        "This file is too large. Maximum size is 10 MB.",
        400,
        "DOCUMENT_TOO_LARGE",
      );
    }

    const binary = Buffer.from(data.base64, "base64");
    const mime =
      data.mimeType ||
      mimeFromExtension(extensionOf(data.filename)) ||
      "application/octet-stream";

    const validationError = validateDocumentFile({
      name: data.filename,
      size: binary.length,
    });
    if (validationError) {
      throw new ApiError(validationError, 400, "DOCUMENT_INVALID_UPLOAD");
    }

    const title =
      data.title?.trim() ||
      data.filename.replace(/\.[^.]+$/, "") ||
      data.filename;
    const uploaded = await documentsApi.upload(token, {
      file: new File([binary], data.filename, { type: mime }),
      filename: data.filename,
      mimeType: mime,
      title,
      folderId: data.folderId ?? null,
    });
    return toClientDoc(uploaded);
  });

/**
 * Download for preview/save: NAS first (mobile parity), then API proxy fallback.
 * NAS token never leaves this server function.
 */
export const downloadDocumentAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const token = requireToken();

    let storageKey: string | null = null;
    let title = "document";
    try {
      const detail = await documentsApi.get(token, data.id);
      storageKey = detail.data?.storageKey ?? null;
      title = detail.data?.title || title;
    } catch {
      // Continue — proxy may still work.
    }

    const listed = await documentsApi.list(token);
    const nas = listed.nas;

    if (nas && storageKey) {
      try {
        const file = await documentsApi.downloadFromNas(nas, storageKey);
        return {
          base64: Buffer.from(file.bytes).toString("base64"),
          contentType: file.contentType,
          filename: title,
        };
      } catch (err) {
        if (err instanceof ApiError && err.code === "NAS_UNAUTHORIZED") {
          const refreshed = await documentsApi.list(token);
          if (refreshed.nas) {
            try {
              const file = await documentsApi.downloadFromNas(
                refreshed.nas,
                storageKey,
              );
              return {
                base64: Buffer.from(file.bytes).toString("base64"),
                contentType: file.contentType,
                filename: title,
              };
            } catch {
              // Fall through to proxy.
            }
          }
        }
      }
    }

    const proxied = await documentsApi.downloadViaProxy(token, data.id);
    return {
      base64: Buffer.from(proxied.bytes).toString("base64"),
      contentType: proxied.contentType,
      filename: proxied.filename || title,
    };
  });
