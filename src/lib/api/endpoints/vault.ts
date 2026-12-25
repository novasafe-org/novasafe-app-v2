import { appConfig } from "@/config";
import { apiFetch, ApiError } from "../http";

const PREFIX = "/api/v1/vault";

function vaultUrl(path: string): string {
  const cleanBase = appConfig.urls.api.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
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

export interface VaultListEnvelope<T> {
  success: boolean;
  source?: string;
  data: T[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    hasNext: boolean;
  };
}

export interface VaultItemResponse<T> {
  success: boolean;
  source?: string;
  data: T;
}

export interface VaultDeleteResponse {
  success: boolean;
  source?: string;
  message?: string;
}

export interface CoreCustomField {
  id: string;
  credential_id?: string;
  field_label?: string;
  field_type?: string;
  field_value?: string;
  is_sensitive?: boolean;
  created_at?: string | Date;
  updated_at?: string | Date;
}

export interface CorePasswordVersion {
  id: string;
  credential_id?: string;
  password?: string;
  is_expired?: boolean;
  created_at?: string | Date;
  updated_at?: string | Date;
}

export interface CoreVaultItem {
  id: string;
  folderId?: string | null;
  type?: string;
  category?: string;
  title?: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  tags?: string[];
  isFavorite?: boolean;
  updatedAt?: string | Date;
  createdAt?: string | Date;
  lastAccessedAt?: string | Date | null;
  password_versions?: CorePasswordVersion[];
  custom_fields?: CoreCustomField[];
  attachment_count?: number;
  field_count?: number;
  attachmentCount?: number;
  fieldCount?: number;
  cardNumber?: string;
  cardHolder?: string;
  cardExpiry?: string;
  cardCvv?: string;
  breached?: boolean;
  mfaSecret?: string | null;
  appPackage?: string | null;
}

export interface VaultItemAttachment {
  id: string;
  itemId: string;
  title: string;
  mimeType: string | null;
  sizeBytes: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomFieldPayload {
  field_label: string;
  field_type: string;
  field_value: string;
  is_sensitive?: boolean;
}

export const vaultApi = {
  listItems(
    token: string,
    options: {
      page?: number;
      limit?: number;
      folderId?: string | null;
      unfiled?: boolean;
    } = {},
  ) {
    const query: Record<string, string | number> = {
      page: options.page ?? 1,
      limit: options.limit ?? 100,
    };
    if (options.unfiled) {
      query.unfiled = "true";
    } else if (options.folderId) {
      query.folderId = options.folderId;
    }
    return apiFetch<VaultListEnvelope<CoreVaultItem>>(`${PREFIX}/items`, {
      method: "GET",
      token,
      query,
    });
  },

  getItem(token: string, id: string, options: { revealSensitive?: boolean } = {}) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(`${PREFIX}/items/${id}`, {
      method: "GET",
      token,
      query: { revealSensitive: options.revealSensitive ? "true" : "false" },
    });
  },

  pullSync(token: string, since?: string) {
    return apiFetch<VaultListEnvelope<CoreVaultItem>>(`${PREFIX}/sync/pull`, {
      method: "GET",
      token,
      query: { since },
    });
  },

  createItem(token: string, payload: Record<string, unknown>) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(`${PREFIX}/items`, {
      method: "POST",
      token,
      body: payload,
    });
  },

  updateItem(token: string, id: string, payload: Record<string, unknown>) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(`${PREFIX}/items/${id}`, {
      method: "PUT",
      token,
      body: payload,
    });
  },

  deleteItem(token: string, id: string) {
    return apiFetch<VaultDeleteResponse>(`${PREFIX}/items/${id}`, {
      method: "DELETE",
      token,
    });
  },

  addCustomField(token: string, itemId: string, payload: CustomFieldPayload) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(`${PREFIX}/items/${itemId}/custom-fields`, {
      method: "POST",
      token,
      body: payload,
    });
  },

  updateCustomField(
    token: string,
    itemId: string,
    fieldId: string,
    payload: Partial<CustomFieldPayload>,
  ) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(
      `${PREFIX}/items/${itemId}/custom-fields/${fieldId}`,
      {
        method: "PUT",
        token,
        body: payload,
      },
    );
  },

  deleteCustomField(token: string, itemId: string, fieldId: string) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(
      `${PREFIX}/items/${itemId}/custom-fields/${fieldId}`,
      {
        method: "DELETE",
        token,
      },
    );
  },

  deletePasswordVersion(token: string, itemId: string, versionId: string) {
    return apiFetch<VaultItemResponse<CoreVaultItem>>(
      `${PREFIX}/items/${itemId}/password-versions/${versionId}`,
      {
        method: "DELETE",
        token,
      },
    );
  },

  listAttachments(token: string, itemId: string) {
    return apiFetch<{ success: boolean; data: VaultItemAttachment[] }>(
      `${PREFIX}/items/${itemId}/attachments`,
      { method: "GET", token },
    );
  },

  async uploadAttachment(
    token: string,
    itemId: string,
    args: { file: Blob; filename: string; mimeType: string },
  ) {
    const form = new FormData();
    form.append("file", args.file, args.filename);
    form.append("mimeType", args.mimeType);
    const response = await fetch(vaultUrl(`${PREFIX}/items/${itemId}/attachments/upload`), {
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
    return body as { success: boolean; data: VaultItemAttachment };
  },

  deleteAttachment(token: string, itemId: string, attachmentId: string) {
    return apiFetch<{ success: boolean }>(`${PREFIX}/items/${itemId}/attachments/${attachmentId}`, {
      method: "DELETE",
      token,
    });
  },

  async downloadAttachment(token: string, itemId: string, attachmentId: string) {
    const response = await fetch(
      vaultUrl(`${PREFIX}/items/${itemId}/attachments/${attachmentId}/download`),
      {
        method: "GET",
        headers: {
          Accept: "*/*",
          Authorization: `Bearer ${token}`,
          "X-Source": appConfig.surface,
          "X-Client-Source": appConfig.surface,
          "X-Client-Platform": "web-ssr",
        },
      },
    );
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
    const disposition = response.headers.get("content-disposition") || "";
    const encoded = disposition.match(/filename="([^"]+)"/i)?.[1];
    let filename = "attachment";
    if (encoded) {
      try {
        filename = decodeURIComponent(encoded);
      } catch {
        filename = encoded;
      }
    }
    return {
      bytes: await response.arrayBuffer(),
      contentType: response.headers.get("content-type") || "application/octet-stream",
      filename,
    };
  },
};

export type VaultApi = typeof vaultApi;
