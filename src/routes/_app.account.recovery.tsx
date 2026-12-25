import { createFileRoute } from "@tanstack/react-router";
import { RecoverySettings } from "@/components/account/simple/RecoverySettings";
import { SettingsPageSkeleton, SettingsQueryError } from "@/components/account/simple/settings-ui";
import {
  accountQueryErrorMessage,
  accountQueryShowsError,
  useRecoveryQuery,
} from "@/lib/account/account-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";

export const Route = createFileRoute("/_app/account/recovery")({
  head: () => ({ meta: [{ title: "Recovery — NovaSafe" }] }),
  component: function RecoveryRoute() {
    const query = useRecoveryQuery();
    const firstVisit = useFirstVisitSkeleton("account-recovery", Boolean(query.data));

    if (accountQueryShowsError(query)) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    if ((!query.data && query.isFetching) || firstVisit) {
      return <SettingsPageSkeleton cards={2} />;
    }

    if (!query.data) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    return <RecoverySettings data={query.data} />;
  },
});
