import { createFileRoute } from "@tanstack/react-router";
import { DevicesSettings } from "@/components/account/simple/DevicesSettings";
import { SettingsPageSkeleton, SettingsQueryError } from "@/components/account/simple/settings-ui";
import {
  accountQueryErrorMessage,
  accountQueryShowsError,
  useDevicesQuery,
} from "@/lib/account/account-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";

export const Route = createFileRoute("/_app/account/devices")({
  head: () => ({ meta: [{ title: "Devices — NovaSafe" }] }),
  component: function DevicesRoute() {
    const query = useDevicesQuery();
    const firstVisit = useFirstVisitSkeleton("account-devices", Boolean(query.data));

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

    return <DevicesSettings initial={query.data} />;
  },
});
