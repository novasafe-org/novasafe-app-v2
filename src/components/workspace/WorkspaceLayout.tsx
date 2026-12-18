import type { ReactNode } from "react";
import { PanelLeftClose, PanelRightOpen } from "lucide-react";

import { SidebarStripShell } from "@/components/shell/SidebarStripShell";
import { clampVaultPanelWidth, useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

import { WorkspaceSidebarCollapsedContext } from "./workspace-sidebar-context";

type WorkspaceLayoutProps = {
  /** Module-specific list / navigation for the secondary sidebar. */
  sidebar: ReactNode;
  /** Module-specific main workspace (details, editors, dashboards, etc.). */
  children: ReactNode;
  sidebarExpandLabel?: string;
  sidebarCollapseLabel?: string;
};

/**
 * Shared two-pane shell: resizable/collapsible secondary sidebar + main content slot.
 * Module pages compose their own sidebar and main content into this layout.
 */
export function WorkspaceLayout({
  sidebar,
  children,
  sidebarExpandLabel = "Show module sidebar",
  sidebarCollapseLabel = "Hide module sidebar",
}: WorkspaceLayoutProps) {
  const vaultPanelOpen = useUI((s) => s.vaultPanelOpen);
  const setVaultPanelOpen = useUI((s) => s.setVaultPanelOpen);
  const vaultPanelWidth = useUI((s) => s.vaultPanelWidth);
  const setVaultPanelWidth = useUI((s) => s.setVaultPanelWidth);

  const sidebarCollapsed = !vaultPanelOpen;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden md:flex-row">
      <SidebarStripShell
        collapsed={sidebarCollapsed}
        expandedWidth={vaultPanelWidth}
        widthLock="md"
        className={cn(
          "relative border-r border-hairline bg-surface",
          "max-md:max-h-[min(45vh,400px)]",
        )}
      >
        <WorkspaceSidebarCollapsedContext.Provider value={sidebarCollapsed}>
          <div
            className={cn(
              "flex h-10 w-full shrink-0 items-center border-b border-hairline px-1",
              sidebarCollapsed ? "justify-center" : "justify-end pr-2",
            )}
          >
            <button
              type="button"
              onClick={() => setVaultPanelOpen(!vaultPanelOpen)}
              className="inline-flex size-8 shrink-0 flex-none items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
              aria-label={sidebarCollapsed ? sidebarExpandLabel : sidebarCollapseLabel}
              title={sidebarCollapsed ? sidebarExpandLabel : sidebarCollapseLabel}
            >
              {sidebarCollapsed ? (
                <PanelRightOpen className="size-4" strokeWidth={1.75} />
              ) : (
                <PanelLeftClose className="size-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          {vaultPanelOpen ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize module sidebar"
              className="absolute right-0 top-0 z-10 hidden h-full w-1.5 cursor-col-resize touch-none md:block hover:bg-brand/20 active:bg-brand/30"
              onPointerDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startWidth = vaultPanelWidth;
                const onMove = (ev: PointerEvent) => {
                  setVaultPanelWidth(
                    clampVaultPanelWidth(startWidth + (ev.clientX - startX)),
                  );
                };
                const onUp = () => {
                  window.removeEventListener("pointermove", onMove);
                  window.removeEventListener("pointerup", onUp);
                };
                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onUp);
              }}
            />
          ) : null}

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto no-scrollbar">
            {sidebar}
          </div>
        </WorkspaceSidebarCollapsedContext.Provider>
      </SidebarStripShell>

      {!vaultPanelOpen ? (
        <div className="hidden max-md:flex shrink-0 border-b border-hairline bg-surface px-2 py-1.5">
          <button
            type="button"
            onClick={() => setVaultPanelOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink-muted hover:bg-muted/70 hover:text-ink"
            aria-label={sidebarExpandLabel}
          >
            <PanelRightOpen className="size-4" strokeWidth={1.75} />
            {sidebarExpandLabel}
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[color:var(--canvas)]">
        {children}
      </div>
    </div>
  );
}