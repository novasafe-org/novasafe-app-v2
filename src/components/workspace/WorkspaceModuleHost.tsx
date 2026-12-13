import type { ComponentType } from "react";
import { useRouterState } from "@tanstack/react-router";

import { resolveWorkspaceModule } from "@/lib/workspace/registry";

/**
 * Picks the active workspace module from the URL and renders its root component.
 */
export function WorkspaceModuleHost() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const mod = resolveWorkspaceModule(pathname);

  if (!mod) {
    return (
      <div className="grid h-full place-items-center p-8 text-sm text-ink-muted">
        No workspace module registered for this route.
      </div>
    );
  }

  const options = mod.resolveOptions?.(pathname);
  const Component = mod.Component as ComponentType<Record<string, unknown>>;
  return <Component {...(options ?? {})} />;
}