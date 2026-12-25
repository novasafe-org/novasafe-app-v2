import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

function AppRoutePending() {
  return (
    <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading page">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
      <div className="h-36 animate-pulse rounded-2xl bg-muted/70" />
      <div className="h-36 animate-pulse rounded-2xl bg-muted/70" />
    </div>
  );
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 60_000,
    defaultPendingMinMs: 0,
    defaultPendingMs: 80,
    defaultPendingComponent: AppRoutePending,
  });

  return router;
};
