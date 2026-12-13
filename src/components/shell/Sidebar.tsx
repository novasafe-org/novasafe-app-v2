import { Link, useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DESKTOP_NAV_PRIMARY,
  DESKTOP_NAV_SYSTEM,
  filterNavByFlags,
  useFeatureFlags,
} from "@/lib/feature-flags";
import { useUI } from "@/lib/ui-store";
import {
  PRIMARY_SIDEBAR_EXPANDED_WIDTH,
  sidebarStripRowClass,
} from "@/lib/sidebar-layout";
import { SidebarStripShell } from "@/components/shell/SidebarStripShell";

const BRAND_ICON_URL = "/brand-icon.png";

function pathMatches(path: string, to: string, label: string): boolean {
  if (to === "/home") return path === "/home" || path === "/";
  if (label === "Cards") return false;
  if (label === "Vault") return path === "/vault";
  if (to === "/account/security") return path.startsWith("/account/security");
  if (to === "/account/devices") return path.startsWith("/account/devices");
  return path === to || path.startsWith(`${to}/`);
}

function NavLink({
  to,
  label,
  icon: Icon,
  active,
  collapsed,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  collapsed: boolean;
}) {
  return (
    <Link
      to={to}
      title={collapsed ? label : undefined}
      className={sidebarStripRowClass({ collapsed, active, tone: "nav" })}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
    >
      <Icon className="size-4 shrink-0 flex-none" strokeWidth={1.75} aria-hidden />
      {!collapsed ? <span className="min-w-0 truncate text-[13px] font-medium">{label}</span> : null}
    </Link>
  );
}

export function Sidebar({ onNew: _onNew }: { onNew?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { flags } = useFeatureFlags();
  const storedMode = useUI((s) => s.primarySidebarMode);
  const primary = filterNavByFlags(DESKTOP_NAV_PRIMARY, flags);
  const system = filterNavByFlags(DESKTOP_NAV_SYSTEM, flags);

  const collapsed =
    storedMode === "icons" || (storedMode as string) === "hidden";

  return (
    <SidebarStripShell
      collapsed={collapsed}
      expandedWidth={PRIMARY_SIDEBAR_EXPANDED_WIDTH}
      className="hidden border-r border-hairline bg-surface md:flex"
    >
      <div className={cn("shrink-0 pb-2 pt-5", collapsed ? "px-1" : "px-4")}>
        <Link
          to="/home"
          className={cn(
            "flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25",
            collapsed
              ? "mx-auto size-9 shrink-0 flex-none justify-center"
              : "min-w-0 gap-2.5",
          )}
          aria-label="NovaSafe Home"
          title={collapsed ? "NovaSafe Home" : undefined}
        >
          <img
            src={BRAND_ICON_URL}
            alt=""
            className="size-7 shrink-0 flex-none rounded-lg object-cover"
          />
          {!collapsed ? (
            <span className="truncate text-sm font-semibold tracking-tight text-ink">
              NovaSafe
            </span>
          ) : null}
        </Link>
      </div>

      <nav
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-3 pt-4",
          collapsed ? "px-1" : "px-2.5",
        )}
        aria-label="Main"
      >
        <ul className="space-y-0.5">
          {primary.map((n) => {
            const active = pathMatches(path, n.to, n.label);
            return (
              <li key={`${n.to}-${n.label}`}>
                <NavLink
                  to={n.to}
                  label={n.label}
                  icon={n.icon}
                  active={active}
                  collapsed={collapsed}
                />
              </li>
            );
          })}
        </ul>

        <div className={cn("my-3 border-t border-hairline", collapsed ? "mx-0.5" : "mx-2")} />

        <ul className="space-y-0.5">
          {system.map((n) => {
            const active = pathMatches(path, n.to, n.label);
            return (
              <li key={`${n.to}-${n.label}`}>
                <NavLink
                  to={n.to}
                  label={n.label}
                  icon={n.icon}
                  active={active}
                  collapsed={collapsed}
                />
              </li>
            );
          })}
        </ul>
      </nav>

      {!collapsed ? (
        <div className="mx-3 mb-4 shrink-0 rounded-xl border border-hairline bg-[color:var(--canvas)] px-3 py-3">
          <p className="text-[13px] font-medium text-ink">Family Vault</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-faint">
            Share access with people you trust.
          </p>
          <Link
            to="/teams"
            className="mt-2.5 inline-flex text-xs font-medium text-brand transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
          >
            Invite family
          </Link>
        </div>
      ) : null}
    </SidebarStripShell>
  );
}