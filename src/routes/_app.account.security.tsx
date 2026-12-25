import { createFileRoute } from "@tanstack/react-router";
import { SecuritySettings } from "@/components/account/simple/SecuritySettings";
import { SettingsPageSkeleton, SettingsQueryError } from "@/components/account/simple/settings-ui";
import {
  accountQueryErrorMessage,
  accountQueryShowsError,
  useSecurityQuery,
} from "@/lib/account/account-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";

export const Route = createFileRoute("/_app/account/security")({
  head: () => ({ meta: [{ title: "Security — NovaSafe" }] }),
  component: function SecurityRoute() {
    const query = useSecurityQuery();
    const firstVisit = useFirstVisitSkeleton("account-security", Boolean(query.data));

    if (accountQueryShowsError(query)) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    if ((!query.data && query.isFetching) || firstVisit) {
      return <SettingsPageSkeleton />;
    }

    if (!query.data) {
      return (
        <SettingsQueryError
          onRetry={() => void query.refetch()}
          message={accountQueryErrorMessage(query.error)}
        />
      );
    }

    return <SecuritySettings data={query.data} />;
  },
});
