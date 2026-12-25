export { ApiError, apiFetch } from "./http";
export type { RequestOptions, ApiErrorBody } from "./http";

export { authApi } from "./endpoints/auth";
export type { AuthApi, AuthUser, ValidateSessionResponse } from "./endpoints/auth";

export { subscriptionsApi } from "./endpoints/subscriptions";
export type {
  SubscriptionsApi,
  SubscriptionState,
  SubscriptionEnvelope,
  SubscriptionEntitlements,
  SubscriptionLimits,
  PlanTier,
  SubscriptionLifecycleStatus,
} from "./endpoints/subscriptions";

export { vaultApi } from "./endpoints/vault";
export type {
  VaultApi,
  CoreVaultItem,
  VaultItemAttachment,
  CoreCustomField,
  CorePasswordVersion,
  CustomFieldPayload,
} from "./endpoints/vault";

export { settingsApi } from "./endpoints/settings";
export type { SettingsApi, SessionDevice } from "./endpoints/settings";

export { dashboardApi } from "./endpoints/dashboard";
export type {
  DashboardApi,
  DashboardOverview,
  DashboardSecuritySummary,
} from "./endpoints/dashboard";

export { foldersApi } from "./endpoints/folders";
export type { FoldersApi, VaultFolderRecord } from "./endpoints/folders";

export { documentsApi } from "./endpoints/documents";
export type {
  DocumentsApi,
  DocumentRecord,
  DocumentFolderRecord,
  NasAuthInfo,
} from "./endpoints/documents";

export { shareApi } from "./endpoints/share";
export type { ShareApi } from "./endpoints/share";
