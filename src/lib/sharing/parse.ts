import {
  SHARE_RESOURCE_TYPES,
  type ResolvedRecipient,
  type ShareDetail,
  type ShareRecipient,
  type ShareResourceType,
  type ShareSummary,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function asDateString(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString();
}

export function parseResourceType(raw: unknown): ShareResourceType {
  const value = String(raw || "vault_item")
    .trim()
    .toLowerCase();
  if ((SHARE_RESOURCE_TYPES as readonly string[]).includes(value)) {
    return value as ShareResourceType;
  }
  if (value === "documents" || value === "file" || value === "files") return "document";
  if (value === "cards") return "card";
  return "vault_item";
}

export function parseRecipient(raw: unknown): ShareRecipient | null {
  const row = asRecord(raw);
  if (!row) return null;
  const email = asString(row.email) || "";
  const id = asString(row.id) || email;
  if (!id && !email) return null;
  return {
    id,
    email,
    userId: asString(row.userId),
    displayName: asString(row.displayName),
    isNovaSafeUser: row.isNovaSafeUser === true,
    status: asString(row.status) || "pending",
    invitedAt: asDateString(row.invitedAt),
    acceptedAt: asDateString(row.acceptedAt),
    revokedAt: asDateString(row.revokedAt),
    suspendedAt: asDateString(row.suspendedAt),
    lastAccessedAt: asDateString(row.lastAccessedAt),
  };
}

export function parseResolvedRecipient(raw: unknown): ResolvedRecipient | null {
  const row = asRecord(raw);
  if (!row) return null;
  const email = asString(row.email);
  if (!email) return null;
  return {
    email,
    isNovaSafeUser: row.isNovaSafeUser === true,
    displayName: asString(row.displayName),
    userId: asString(row.userId),
    note: asString(row.note),
  };
}

export function parseShareSummary(raw: unknown): ShareSummary | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  if (!id) return null;
  const shareIdsRaw = Array.isArray(row.shareIds) ? row.shareIds : [];
  const shareIds = shareIdsRaw.map((value) => String(value)).filter(Boolean);
  const recipients = Array.isArray(row.recipients)
    ? row.recipients.map(parseRecipient).filter((item): item is ShareRecipient => Boolean(item))
    : [];
  const previewRaw = Array.isArray(row.recipientPreview) ? row.recipientPreview : [];
  return {
    id,
    shareIds: shareIds.length > 0 ? shareIds : [id],
    resourceId: asString(row.resourceId),
    itemName: asString(row.itemName) || asString(row.resourceName) || "Shared item",
    resourceType: parseResourceType(row.resourceType),
    permission: asString(row.permission) || "viewer",
    permissionLabel: asString(row.permissionLabel) || "View only",
    status: asString(row.status) || "active",
    expiresAt: asDateString(row.expiresAt),
    lastAccessedAt: asDateString(row.lastAccessedAt),
    recipientCount: Number(row.recipientCount ?? recipients.length) || recipients.length,
    activeRecipientCount: Number(row.activeRecipientCount ?? 0) || 0,
    recipientPreview: previewRaw.map((value) => String(value)).filter(Boolean),
    recipientOverflow: Number(row.recipientOverflow ?? 0) || 0,
    recipients,
    senderName: asString(row.senderName),
    senderEmail: asString(row.senderEmail),
    recipientStatus: asString(row.recipientStatus),
    canEdit: row.canEdit === true,
    createdAt: asDateString(row.createdAt),
    updatedAt: asDateString(row.updatedAt),
  };
}

export function parseShareDetail(raw: unknown): ShareDetail | null {
  const summary = parseShareSummary(raw);
  const row = asRecord(raw);
  if (!summary || !row) return null;
  return {
    ...summary,
    senderId: asString(row.senderId),
    revokedAt: asDateString(row.revokedAt),
  };
}

export function parseShareList(raw: unknown): ShareSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseShareSummary).filter((item): item is ShareSummary => Boolean(item));
}
