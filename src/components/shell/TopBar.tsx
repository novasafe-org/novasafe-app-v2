import { Bell, CircleHelp, FileText, KeyRound, PanelLeft, Plus } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";

import { getClientSession } from "@/lib/auth";
import { useDocumentsUi } from "@/lib/documents-ui-store";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useUI } from "@/lib/ui-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlobalSearch } from "./GlobalSearch";
import { UserMenu } from "./UserMenu";

export function TopBar({
  query,
  onQuery,
  onNew,
}: {
  query: string;
  onQuery: (v: string) => void;
  onNew?: () => void;
}) {
  const session = getClientSession();
  const displayName = session?.user?.name?.trim() || session?.user?.email || "Account";
  const { primarySidebarMode, togglePrimarySidebar } = useUI();
  const documentsEnabled = useFeatureFlag("documents");
  const setUploadOpen = useDocumentsUi((s) => s.setUploadOpen);
  const navigate = useNavigate();

  const sidebarCollapsed =
    primarySidebarMode === "icons" || (primarySidebarMode as string) === "hidden";
  const sidebarToggleLabel = sidebarCollapsed
    ? "Expand navigation sidebar"
    : "Collapse navigation sidebar";

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-2 border-b border-hairline bg-surface px-3 sm:gap-3 sm:px-4 md:px-6">
      <button
        type="button"
        className="hidden md:grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
        onClick={togglePrimarySidebar}
        aria-label={sidebarToggleLabel}
        title={sidebarToggleLabel}
      >
        <PanelLeft className="size-4" strokeWidth={1.75} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-xl">
          <GlobalSearch query={query} onQuery={onQuery} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
              aria-label="Add"
              title="Add"
            >
              <Plus className="size-4" strokeWidth={1.75} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[11.5rem] rounded-xl p-1.5">
            <DropdownMenuItem
              className="cursor-pointer rounded-lg px-2.5 py-2"
              onSelect={() => onNew?.()}
            >
              <KeyRound className="size-3.5 text-brand" strokeWidth={1.75} />
              Vault Item
            </DropdownMenuItem>
            {documentsEnabled ? (
              <DropdownMenuItem
                className="cursor-pointer rounded-lg px-2.5 py-2"
                onSelect={() => {
                  setUploadOpen(true);
                  void navigate({ to: "/documents" });
                }}
              >
                <FileText className="size-3.5 text-brand" strokeWidth={1.75} />
                Documents
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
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
