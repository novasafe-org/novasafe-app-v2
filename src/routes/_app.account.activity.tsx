import { createFileRoute } from "@tanstack/react-router";
import { ActivitySettings } from "@/components/account/simple/ActivitySettings";
import { SettingsPageSkeleton, SettingsQueryError } from "@/components/account/simple/settings-ui";
import {
  accountQueryErrorMessage,
  accountQueryShowsError,
  useActivityQuery,
} from "@/lib/account/account-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";

export const Route = createFileRoute("/_app/account/activity")({
  head: () => ({ meta: [{ title: "Activity — NovaSafe" }] }),
  component: function ActivityRoute() {
    const query = useActivityQuery();
    const firstVisit = useFirstVisitSkeleton("account-activity", Boolean(query.data));

    if (accountQueryShowsError(query)) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    if ((!query.data && query.isFetching) || firstVisit) {
      return <SettingsPageSkeleton cards={1} />;
    }

    if (!query.data) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    return <ActivitySettings data={query.data} />;
  },
});
