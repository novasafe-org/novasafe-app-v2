import { useEffect } from "react";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { MobileNav } from "./MobileNav";
import { NewItemModal } from "@/components/vault/NewItemModal";
import { ShareModal } from "@/components/vault/ShareModal";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useVault } from "@/lib/vault-store";
import { useUI } from "@/lib/ui-store";
import { useSessionTimeout } from "@/lib/auth/use-session-timeout";
import { cn } from "@/lib/utils";

export function AppShell() {
  const theme = useVault((s) => s.theme);
  const { query, setQuery, newOpen, setNewOpen } = useUI();
  const sharingEnabled = useFeatureFlag("sharing");
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isHome = path === "/home";
  useSessionTimeout();

  useEffect(() => {
    const apply = () => {
      const dark =
        theme === "dark" ||
        (theme === "system" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setNewOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const el = document.querySelector<HTMLInputElement>(
          'input[aria-label="Search vault"]',
        );
        el?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setNewOpen]);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[color:var(--canvas)]">
      <div className="mx-auto flex h-full max-w-[1440px] min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 overflow-hidden border-x border-hairline bg-surface">
          <Sidebar onNew={() => setNewOpen(true)} />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[color:var(--canvas)]">
            <TopBar query={query} onQuery={setQuery} onNew={() => setNewOpen(true)} />
            <main className={cn("min-h-0 flex-1", isHome ? "overflow-y-auto" : "overflow-hidden")}>
              <Outlet />
            </main>
          </div>
        </div>
      </div>
      <MobileNav />
      <NewItemModal open={newOpen} onClose={() => setNewOpen(false)} />
      {sharingEnabled ? <ShareModal /> : null}
    </div>
  );
}
