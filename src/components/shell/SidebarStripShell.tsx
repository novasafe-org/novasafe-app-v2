import type { CSSProperties, ReactNode } from "react";

import {
  SIDEBAR_ICON_STRIP_WIDTH,
  SIDEBAR_STRIP_TRANSITION,
  resolveSidebarShellWidth,
  sidebarShellWidthStyle,
} from "@/lib/sidebar-layout";
import { cn } from "@/lib/utils";

type SidebarStripShellProps = {
  collapsed: boolean;
  /** Pixel width when expanded (icon strip width is fixed globally). */
  expandedWidth: number;
  className?: string;
  innerClassName?: string;
  style?: CSSProperties;
  animateWidth?: boolean;
  /** `always` = lock width at all breakpoints. `md` = full width below md, locked from md up. */
  widthLock?: "always" | "md";
  children: ReactNode;
};

/**
 * Sidebar width shell: locks outer width; inner is always `w-full` of that shell.
 * Collapsed width always matches {@link SIDEBAR_ICON_STRIP_WIDTH} — never a wide inner clip.
 */
export function SidebarStripShell({
  collapsed,
  expandedWidth,
  className,
  innerClassName,
  style,
  animateWidth = true,
  widthLock = "always",
  children,
}: SidebarStripShellProps) {
  const shellWidth = resolveSidebarShellWidth(collapsed, expandedWidth);
  const lockedStyle = sidebarShellWidthStyle(collapsed, expandedWidth);

  const shellVars: CSSProperties = {
    ["--ns-sidebar-w" as string]: `${shellWidth}px`,
    ["--ns-sidebar-icon-w" as string]: `${SIDEBAR_ICON_STRIP_WIDTH}px`,
    ["--ns-sidebar-expanded-w" as string]: `${expandedWidth}px`,
  };

  return (
    <div
      className={cn(
        "ns-sidebar-shell flex min-h-0 shrink-0 flex-col overflow-x-hidden overflow-y-hidden",
        animateWidth && SIDEBAR_STRIP_TRANSITION,
        widthLock === "md" &&
          (collapsed
            ? "max-md:hidden md:w-[var(--ns-sidebar-w)] md:min-w-[var(--ns-sidebar-w)] md:max-w-[var(--ns-sidebar-w)]"
            : "w-full min-w-0 max-w-none md:w-[var(--ns-sidebar-w)] md:min-w-[var(--ns-sidebar-w)] md:max-w-[var(--ns-sidebar-w)]"),
        widthLock === "always" &&
          "w-[var(--ns-sidebar-w)] min-w-[var(--ns-sidebar-w)] max-w-[var(--ns-sidebar-w)]",
        className,
      )}
      style={{ ...shellVars, ...(widthLock === "always" ? lockedStyle : {}), ...style }}
    >
      <div className={cn("flex h-full min-h-0 w-full max-w-full flex-col", innerClassName)}>
        {children}
      </div>
    </div>
  );
}