import { useQuery, type QueryClient } from "@tanstack/react-query";
import {
  loadActivityAction,
  loadDevicesAction,
  loadMembershipAction,
  loadProfileAction,
  loadRecoveryAction,
  loadSecurityAction,
} from "@/lib/account/server-actions";

const STALE_MS = 60_000;
const ACCOUNT_QUERY_RETRY = 1;

export function accountQueryShowsError(query: { data: unknown; isError: boolean }): boolean {
  return query.isError && !query.data;
}

export function accountQueryErrorMessage(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

export const accountQueryKeys = {
  profile: ["account", "profile"] as const,
  security: ["account", "security"] as const,
  devices: ["account", "devices"] as const,
  activity: ["account", "activity"] as const,
  recovery: ["account", "recovery"] as const,
  billing: ["account", "billing"] as const,
};

export type AccountPrefetchPage = keyof typeof accountQueryKeys;

const accountQueryDefs = {
  profile: {
    queryKey: accountQueryKeys.profile,
    queryFn: () => loadProfileAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
  security: {
    queryKey: accountQueryKeys.security,
    queryFn: () => loadSecurityAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
  devices: {
    queryKey: accountQueryKeys.devices,
    queryFn: () => loadDevicesAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
  activity: {
    queryKey: accountQueryKeys.activity,
    queryFn: () => loadActivityAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
  recovery: {
    queryKey: accountQueryKeys.recovery,
    queryFn: () => loadRecoveryAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
  billing: {
    queryKey: accountQueryKeys.billing,
    queryFn: () => loadMembershipAction(),
    staleTime: STALE_MS,
    retry: ACCOUNT_QUERY_RETRY,
  },
} as const;

export function prefetchAccountPage(queryClient: QueryClient, page: AccountPrefetchPage) {
  switch (page) {
    case "profile":
      return queryClient.prefetchQuery(accountQueryDefs.profile);
    case "security":
      return queryClient.prefetchQuery(accountQueryDefs.security);
    case "devices":
      return queryClient.prefetchQuery(accountQueryDefs.devices);
    case "activity":
      return queryClient.prefetchQuery(accountQueryDefs.activity);
    case "recovery":
      return queryClient.prefetchQuery(accountQueryDefs.recovery);
    case "billing":
      return queryClient.prefetchQuery(accountQueryDefs.billing);
  }
}

export function useProfileQuery() {
  return useQuery(accountQueryDefs.profile);
}

export function useSecurityQuery() {
  return useQuery(accountQueryDefs.security);
}

export function useDevicesQuery() {
  return useQuery(accountQueryDefs.devices);
}

export function useActivityQuery() {
  return useQuery(accountQueryDefs.activity);
}

export function useRecoveryQuery() {
  return useQuery(accountQueryDefs.recovery);
}

export function useBillingQuery() {
  return useQuery(accountQueryDefs.billing);
}

export const ACCOUNT_NAV_PREFETCH: Record<string, AccountPrefetchPage> = {
  "/account/profile": "profile",
  "/account/security": "security",
  "/account/devices": "devices",
  "/account/activity": "activity",
  "/account/recovery": "recovery",
  "/account/billing": "billing",
};
