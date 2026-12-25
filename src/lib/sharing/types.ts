export const SHARE_RESOURCE_TYPES = ["vault_item", "card", "document"] as const;
export type ShareResourceType = (typeof SHARE_RESOURCE_TYPES)[number];

/** Backend-accepted expiry presets. 2 and 30 days are not accepted by the API. */
export const SHARE_EXPIRY_PRESETS_DAYS = [1, 3, 7, 15] as const;
export type ShareExpiryPresetDays = (typeof SHARE_EXPIRY_PRESETS_DAYS)[number];
export const SHARE_EXPIRY_DEFAULT_DAYS: ShareExpiryPresetDays = 7;
export const SHARE_MAX_RECIPIENTS = 5;

export type SharePermissionValue = "viewer" | "editor";

export type ShareResourceRef = {
  id: string;
  title: string;
  resourceType: ShareResourceType;
  category?: string;
};

export type ResolvedRecipient = {
  email: string;
  isNovaSafeUser: boolean;
  displayName: string | null;
  userId: string | null;
  note: string | null;
};

export type ShareRecipient = {
  id: string;
  email: string;
  userId: string | null;
  displayName: string | null;
  isNovaSafeUser: boolean;
  status: string;
  invitedAt?: string | null;
  acceptedAt?: string | null;
  revokedAt?: string | null;
  suspendedAt?: string | null;
  lastAccessedAt?: string | null;
};

export type ShareSummary = {
  id: string;
  shareIds: string[];
  resourceId: string | null;
  itemName: string;
  resourceType: ShareResourceType;
  permission: string;
  permissionLabel: string;
  status: string;
  expiresAt: string | null;
  lastAccessedAt: string | null;
  recipientCount: number;
  activeRecipientCount: number;
  recipientPreview: string[];
  recipientOverflow: number;
  recipients: ShareRecipient[];
  senderName: string | null;
  senderEmail: string | null;
  recipientStatus: string | null;
  canEdit: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

export type ShareDetail = ShareSummary & {
  senderId: string | null;
  revokedAt: string | null;
};

export type CreateShareInput = {
  resources: ShareResourceRef[];
  recipientEmails: string[];
  permission: SharePermissionValue;
  expiresInDays: ShareExpiryPresetDays;
};

export type CreateShareResult = {
  shares: ShareSummary[];
  failures: Array<{ resourceType: ShareResourceType; message: string; code?: string }>;
};
