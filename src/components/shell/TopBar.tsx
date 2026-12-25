import { Bell, CircleHelp, PanelLeft, Search } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { getClientSession } from "@/lib/auth";
import { useUI } from "@/lib/ui-store";
import { UserMenu } from "./UserMenu";

export function TopBar({
  query,
  onQuery,
}: {
  query: string;
  onQuery: (v: string) => void;
  onNew?: () => void;
}) {
  const session = getClientSession();
  const displayName = session?.user?.name?.trim() || session?.user?.email || "Account";
  const { primarySidebarMode, togglePrimarySidebar } = useUI();

  const sidebarCollapsed =
    primarySidebarMode === "icons" || (primarySidebarMode as string) === "hidden";
  const sidebarToggleLabel = sidebarCollapsed
    ? "Expand navigation sidebar"
    : "Collapse navigation sidebar";

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-3 border-b border-hairline bg-surface px-4 md:px-6">
      <button
        type="button"
        className="hidden md:grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
        onClick={togglePrimarySidebar}
        aria-label={sidebarToggleLabel}
        title={sidebarToggleLabel}
      >
        <PanelLeft className="size-4" strokeWidth={1.75} />
      </button>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-16 sm:px-24">
        <label className="pointer-events-auto group flex h-9 w-full max-w-xl items-center gap-2 rounded-lg border border-hairline bg-[color:var(--canvas)] px-3 transition-colors focus-within:border-brand/30 focus-within:bg-surface">
          <Search className="size-3.5 shrink-0 text-ink-faint" strokeWidth={1.75} aria-hidden />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search anything…"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
            aria-label="Search vault"
          />
          <kbd className="hidden h-5 items-center rounded border border-hairline bg-surface px-1.5 text-[10px] text-ink-faint sm:inline-flex">
            Ctrl K
          </kbd>
        </label>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          className="relative grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell className="size-4" strokeWidth={1.75} />
        </button>
        <Link
          to="/account/profile"
          className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
          aria-label="Help"
          title="Help"
        >
          <CircleHelp className="size-4" strokeWidth={1.75} />
        </Link>
        <div className="ml-1 flex items-center gap-2 pl-1">
          <UserMenu />
          <span className="hidden max-w-[140px] truncate text-sm text-ink-muted sm:inline">
            {displayName}
          </span>
        </div>
      </div>
    </header>
  );
}
