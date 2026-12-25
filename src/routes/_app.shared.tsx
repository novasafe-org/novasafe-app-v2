import { createFileRoute } from "@tanstack/react-router";

import { SharingPage } from "@/components/sharing/SharingPage";
import { featureFlagBeforeLoad } from "@/lib/feature-flags";

export const Route = createFileRoute("/_app/shared")({
  beforeLoad: featureFlagBeforeLoad("sharing"),
  head: () => ({ meta: [{ title: "Sharing — NovaSafe" }] }),
  component: () => <SharingPage />,
});
