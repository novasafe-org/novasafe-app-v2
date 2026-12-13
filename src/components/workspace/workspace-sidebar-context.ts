import { createContext, useContext } from "react";

/** True when the workspace secondary sidebar is minimized to the icon strip. */
export const WorkspaceSidebarCollapsedContext = createContext(false);

export function useWorkspaceSidebarCollapsed() {
  return useContext(WorkspaceSidebarCollapsedContext);
}