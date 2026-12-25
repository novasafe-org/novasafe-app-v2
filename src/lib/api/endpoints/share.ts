import { apiFetch } from "../http";

const PREFIX = "/api/v1/share";

export type ShareListEnvelope = {
  success: boolean;
  shares?: unknown[];
  message?: string;
  code?: string;
};

export type ShareItemEnvelope = {
  success: boolean;
  share?: unknown;
  message?: string;
  code?: string;
};

export type ResolveRecipientsEnvelope = {
  success: boolean;
  recipients?: unknown[];
  message?: string;
  code?: string;
};

export type CreateShareEnvelope = {
  success: boolean;
  shares?: unknown[];
  message?: string;
  code?: string;
  expiresInDays?: number;
};

export const shareApi = {
  list(token: string, type: "sent" | "received", status?: string) {
    return apiFetch<ShareListEnvelope>(`${PREFIX}/list`, {
      method: "GET",
      token,
      query: { type, status },
    });
  },

  resolveRecipients(token: string, emails: string[]) {
    return apiFetch<ResolveRecipientsEnvelope>(`${PREFIX}/resolve-recipients`, {
      method: "POST",
      token,
      body: { emails },
    });
  },

  create(
    token: string,
    body: {
      resourceIds: string[];
      recipientEmails: string[];
      permission: string;
      expiresInDays: number;
      resourceType: string;
    },
  ) {
    return apiFetch<CreateShareEnvelope>(`${PREFIX}/create`, {
      method: "POST",
      token,
      body: { ...body, source: "web" },
    });
  },

  get(token: string, shareId: string) {
    return apiFetch<ShareItemEnvelope>(`${PREFIX}/${encodeURIComponent(shareId)}`, {
      method: "GET",
      token,
    });
  },

  revokeAll(token: string, shareId: string) {
    return apiFetch<ShareItemEnvelope>(`${PREFIX}/${encodeURIComponent(shareId)}/revoke-all`, {
      method: "POST",
      token,
      body: {},
    });
  },

  revokeRecipient(token: string, shareId: string, recipientId: string) {
    return apiFetch<ShareItemEnvelope>(
      `${PREFIX}/${encodeURIComponent(shareId)}/recipients/${encodeURIComponent(recipientId)}/revoke`,
      { method: "POST", token, body: {} },
    );
  },

  accept(token: string, shareId: string) {
    return apiFetch<ShareItemEnvelope>(`${PREFIX}/${encodeURIComponent(shareId)}/accept`, {
      method: "POST",
      token,
      body: {},
    });
  },

  decline(token: string, shareId: string) {
    return apiFetch<ShareItemEnvelope>(`${PREFIX}/${encodeURIComponent(shareId)}/decline`, {
      method: "POST",
      token,
      body: {},
    });
  },

  touch(token: string, shareId: string) {
    return apiFetch<ShareItemEnvelope>(`${PREFIX}/${encodeURIComponent(shareId)}/touch`, {
      method: "POST",
      token,
      body: {},
    });
  },
};

export type ShareApi = typeof shareApi;
