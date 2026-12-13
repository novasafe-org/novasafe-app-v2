import { lazy, Suspense } from "react";

import { WorkspaceLayout } from "@/components/workspace/WorkspaceLayout";
import { DocumentsWorkspaceSidebar } from "@/components/workspace/modules/DocumentsWorkspaceSidebar";

const DocumentsView = lazy(() =>
  import("@/components/docs/DocumentsView").then((m) => ({ default: m.DocumentsView })),
);

/** Documents module — folder sidebar slot + document workspace in main pane. */
export function DocumentsWorkspaceModule() {
  return (
    <WorkspaceLayout
      sidebar={<DocumentsWorkspaceSidebar />}
      sidebarExpandLabel="Show documents sidebar"
      sidebarCollapseLabel="Hide documents sidebar"
    >
      <Suspense
        fallback={<div className="p-6 text-sm text-ink-muted">Loading documents…</div>}
      >
        <DocumentsView />
      </Suspense>
    </WorkspaceLayout>
  );
}