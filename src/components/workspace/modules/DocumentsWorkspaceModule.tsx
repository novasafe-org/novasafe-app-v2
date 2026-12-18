import { lazy, Suspense } from "react";

import { WorkspaceLayout } from "@/components/workspace/WorkspaceLayout";
import { DocumentsWorkspaceSidebar } from "@/components/workspace/modules/DocumentsWorkspaceSidebar";

const DocumentsPage = lazy(() =>
  import("@/components/docs/DocumentsPage").then((m) => ({ default: m.DocumentsPage })),
);

/** Documents module — folder sidebar + document browser (same shell as Vault). */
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
        <DocumentsPage />
      </Suspense>
    </WorkspaceLayout>
  );
}
