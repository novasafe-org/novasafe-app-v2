import type { QueryClient } from "@tanstack/react-query";

type PrefetchRouter = {
  preloadRoute: (opts: { to: string }) => Promise<unknown>;
};

import { prefetchAccountPage } from "@/lib/account/account-queries";
import { DOCUMENTS_QUERY_KEY } from "@/lib/documents/query-keys";
import { listDocumentsWorkspaceAction } from "@/lib/documents/server-actions";
import { isFlagEnabled } from "@/lib/feature-flags/defaults";
import { readCachedFeatureFlags } from "@/lib/feature-flags/storage";
import { prefetchHomeDashboard } from "@/lib/home/home-queries";
import { listVaultFoldersAction, listVaultItemsAction } from "@/lib/vault/server-actions";
import { listReceivedSharesAction, listSentSharesAction } from "@/lib/sharing/server-actions";
import { SHARES_RECEIVED_QUERY_KEY, SHARES_SENT_QUERY_KEY } from "@/lib/sharing/query-keys";

export const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;
export const VAULT_FOLDERS_QUERY_KEY = ["vault", "folders"] as const;

const PREFETCH_ROUTES = [
  "/home",
  "/vault",
  "/documents",
  "/notes",
  "/favorites",
  "/archive",
  "/shared",
  "/otp",
  "/account/profile",
  "/account/security",
  "/account/devices",
  "/account/activity",
  "/account/recovery",
  "/account/billing",
] as const;

let startedForSession = false;

export function resetAppShellPrefetch(): void {
  startedForSession = false;
}

export function prefetchAppShell(queryClient: QueryClient, router: PrefetchRouter): void {
  if (typeof window === "undefined") return;
  if (startedForSession) return;
  startedForSession = true;

  const flags = readCachedFeatureFlags()?.flags ?? {};
  const documentsOn = isFlagEnabled(flags, "documents");

  void Promise.allSettled([
    prefetchHomeDashboard(queryClient),
    queryClient.prefetchQuery({
      queryKey: VAULT_ITEMS_QUERY_KEY,
      queryFn: () => listVaultItemsAction({ data: {} }),
      staleTime: 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: VAULT_FOLDERS_QUERY_KEY,
      queryFn: () => listVaultFoldersAction(),
      staleTime: 60_000,
    }),
    documentsOn
      ? queryClient.prefetchQuery({
          queryKey: DOCUMENTS_QUERY_KEY,
          queryFn: () => listDocumentsWorkspaceAction(),
          staleTime: 30_000,
        })
      : Promise.resolve(),
    prefetchAccountPage(queryClient, "profile"),
    prefetchAccountPage(queryClient, "security"),
    prefetchAccountPage(queryClient, "devices"),
    prefetchAccountPage(queryClient, "activity"),
    prefetchAccountPage(queryClient, "recovery"),
    isFlagEnabled(flags, "sharing")
      ? queryClient.prefetchQuery({
          queryKey: SHARES_SENT_QUERY_KEY,
          queryFn: () => listSentSharesAction(),
          staleTime: 30_000,
        })
      : Promise.resolve(),
    isFlagEnabled(flags, "sharing")
      ? queryClient.prefetchQuery({
          queryKey: SHARES_RECEIVED_QUERY_KEY,
          queryFn: () => listReceivedSharesAction(),
          staleTime: 30_000,
        })
      : Promise.resolve(),
    prefetchAccountPage(queryClient, "billing"),
    ...PREFETCH_ROUTES.map((to) => {
      if (to === "/documents" && !documentsOn) return Promise.resolve();
      if (to === "/notes" && !isFlagEnabled(flags, "secure_notes")) return Promise.resolve();
      if (to === "/shared" && !isFlagEnabled(flags, "sharing")) return Promise.resolve();
      if (to === "/otp" && !isFlagEnabled(flags, "otp")) return Promise.resolve();
      return router.preloadRoute({ to }).catch(() => undefined);
    }),
  ]);
}
