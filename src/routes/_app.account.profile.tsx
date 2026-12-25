import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { ProfileSettings } from "@/components/account/simple/ProfileSettings";
import { SettingsPageSkeleton, SettingsQueryError } from "@/components/account/simple/settings-ui";
import {
  accountQueryErrorMessage,
  accountQueryShowsError,
  useProfileQuery,
} from "@/lib/account/account-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";

const appRoute = getRouteApi("/_app");

export const Route = createFileRoute("/_app/account/profile")({
  head: () => ({ meta: [{ title: "Profile — NovaSafe" }] }),
  component: function ProfilePage() {
    const { user } = appRoute.useRouteContext();
    const query = useProfileQuery();
    const firstVisit = useFirstVisitSkeleton("account-profile", Boolean(query.data));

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

    return <ProfileSettings user={user} data={query.data} />;
  },
});
