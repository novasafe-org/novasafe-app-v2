import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** Shared width for primary + secondary collapsed icon strips (px). */
export const SIDEBAR_ICON_STRIP_WIDTH = 56;

export const PRIMARY_SIDEBAR_EXPANDED_WIDTH = 188;

export const SIDEBAR_STRIP_TRANSITION =
  "transition-[width,min-width,max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

export function resolveSidebarShellWidth(
  collapsed: boolean,
  expandedWidth: number,
): number {
  return collapsed ? SIDEBAR_ICON_STRIP_WIDTH : expandedWidth;
}

/** Locks outer + inner shells to the same pixel width (prevents clip/centering bugs). */
export function sidebarShellWidthStyle(
  collapsed: boolean,
  expandedWidth: number,
): CSSProperties {
  const w = resolveSidebarShellWidth(collapsed, expandedWidth);
  const px = `${w}px`;
  return {
    width: px,
    minWidth: px,
    maxWidth: px,
  };
}

type SidebarStripRowOptions = {
  collapsed: boolean;
  active: boolean;
  /** Nav uses brand-soft; vault list rows use accent surface. */
  tone?: "nav" | "vault";
};

/**
 * Hit target + active background for a sidebar row.
 * Collapsed: fixed 36×36 rounded square centered on the icon.
 * Expanded: full-width rounded row behind icon (+ label).
 */
export function sidebarStripRowClass({
  collapsed,
  active,
  tone = "nav",
}: SidebarStripRowOptions): string {
  const idle =
    tone === "vault"
      ? "text-ink hover:bg-muted/70"
      : "text-ink-muted hover:bg-muted/70 hover:text-ink";

  const activeCls =
    tone === "vault"
      ? "bg-accent text-ink"
      : "bg-[color:var(--brand-soft)] text-brand";

  return cn(
    "relative flex items-center text-left transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25",
    collapsed
      ? "mx-auto size-9 shrink-0 flex-none justify-center rounded-lg p-0"
      : tone === "vault"
        ? "w-full gap-3 rounded-xl px-2.5 py-2"
        : "w-full gap-2.5 rounded-lg px-2.5 py-2",
    active ? activeCls : idle,
  );
}