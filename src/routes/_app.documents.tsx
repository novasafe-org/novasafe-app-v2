import { createFileRoute } from "@tanstack/react-router";

import { DocumentsWorkspaceModule } from "@/components/workspace/modules/DocumentsWorkspaceModule";
import { featureFlagBeforeLoad } from "@/lib/feature-flags";

export const Route = createFileRoute("/_app/documents")({
  beforeLoad: featureFlagBeforeLoad("documents"),
  head: () => ({ meta: [{ title: "Documents — NovaSafe" }] }),
  component: DocumentsRoute,
});

function DocumentsRoute() {
  return <DocumentsWorkspaceModule />;
}