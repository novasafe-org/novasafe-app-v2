import { createFileRoute } from "@tanstack/react-router";

import { HomeDashboard } from "@/components/home/HomeDashboard";

export const Route = createFileRoute("/_app/home")({
  head: () => ({ meta: [{ title: "Home — NovaSafe" }] }),
  component: () => <HomeDashboard />,
});
