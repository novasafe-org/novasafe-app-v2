import { useQuery, type QueryClient } from "@tanstack/react-query";

import { loadHomeDashboardAction } from "@/lib/home/server-actions";

export const HOME_DASHBOARD_QUERY_KEY = ["home", "dashboard"] as const;

export const homeDashboardQuery = {
  queryKey: HOME_DASHBOARD_QUERY_KEY,
  queryFn: () => loadHomeDashboardAction(),
  staleTime: 60_000,
} as const;

export function useHomeDashboardQuery() {
  return useQuery(homeDashboardQuery);
}

export function prefetchHomeDashboard(queryClient: QueryClient) {
  return queryClient.prefetchQuery(homeDashboardQuery);
}
