import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import {
  ChevronRight,
  CreditCard,
  FileUp,
  FolderPlus,
  KeyRound,
  MoreHorizontal,
  Share2,
  ShieldCheck,
  Smartphone,
  Tablet,
  Monitor,
  Users,
} from "lucide-react";

import { type HomeDashboardData, type HomeActivityItem } from "@/lib/home/server-actions";
import { useHomeDashboardQuery } from "@/lib/home/home-queries";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

function firstNameFromUser(name?: string | null, email?: string | null): string {
  const raw = (name || "").trim();
  if (raw) return raw.split(/\s+/)[0]!;
  const local = (email || "").split("@")[0] || "there";
  return local.charAt(0).toUpperCase() + local.slice(1);
}

function relativeTime(iso?: string): string {
  if (!iso) return "Recently";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "Recently";
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString();
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return reduced;
}

/** Soft count-up for security score; snaps instantly under reduced-motion. */
function AnimatedScore({ value }: { value: number }) {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(reduced ? value : 0);
  const displayRef = useRef(display);
  const frameRef = useRef<number | null>(null);
  displayRef.current = display;

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    const from = displayRef.current;
    const to = value;
    if (from === to) return;
    const duration = 420;
    const start = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    };
  }, [value, reduced]);

  return <>{display}</>;
}

function countMeta(count: number | null | undefined, singular: string): string {
  if (count == null) return "Open";
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

function ActivityGlyph({ category }: { category: string }) {
  if (category === "Document") return <FileUp className="size-4" strokeWidth={1.75} />;
  if (category === "Card") return <CreditCard className="size-4" strokeWidth={1.75} />;
  if (category === "2FA") return <ShieldCheck className="size-4" strokeWidth={1.75} />;
  return <KeyRound className="size-4" strokeWidth={1.75} />;
}

function DeviceGlyph({ label }: { label: string }) {
  const lower = label.toLowerCase();
  if (lower.includes("ipad") || lower.includes("tablet")) {
    return <Tablet className="size-4" strokeWidth={1.75} />;
  }
  if (lower.includes("android") || lower.includes("phone") || lower.includes("iphone")) {
    return <Smartphone className="size-4" strokeWidth={1.75} />;
  }
  return <Monitor className="size-4" strokeWidth={1.75} />;
}

export function HomeDashboard() {
  const { user } = useRouteContext({ from: "/_app" });
  const navigate = useNavigate();
  const setNewOpen = useUI((s) => s.setNewOpen);
  const setNewItemType = useUI((s) => s.setNewItemType);
  const dashboardQuery = useHomeDashboardQuery();
  const result = dashboardQuery.data;
  const data: HomeDashboardData | null = result?.ok ? result : null;
  const error =
    result && !result.ok
      ? result.message
      : dashboardQuery.isError
        ? "Could not load dashboard."
        : null;
  const firstVisitSkeleton = useFirstVisitSkeleton(
    "home",
    Boolean(dashboardQuery.data) || dashboardQuery.isError,
  );
  const loading =
    firstVisitSkeleton ||
    (!dashboardQuery.data && dashboardQuery.isFetching && !dashboardQuery.isError);
  const contentReady =
    (Boolean(dashboardQuery.data) || dashboardQuery.isError) && !firstVisitSkeleton;

  const greetingName = useMemo(
    () => firstNameFromUser(user?.name, user?.email),
    [user?.email, user?.name],
  );

  const openNew = (type: "password" | "card" | "note") => {
    setNewItemType(type);
    setNewOpen(true);
  };

  const security = data?.security;
  const score = security?.score;
  const hasScore = typeof score === "number" && !loading && !!data;
  const counts = data?.counts;

  const checklist = [
    security
      ? {
          id: "password",
          label: security.hasPassword ? "Master password set" : "Master password not set",
          ok: security.hasPassword,
        }
      : null,
    security
      ? {
          id: "2fa",
          label: security.twoFactorEnabled ? "2FA enabled" : "2FA not enabled",
          ok: security.twoFactorEnabled,
        }
      : null,
    security
      ? {
          id: "suspicious",
          label:
            security.suspiciousSessions === 0
              ? "No suspicious sessions"
              : `${security.suspiciousSessions} suspicious session${security.suspiciousSessions === 1 ? "" : "s"}`,
          ok: security.suspiciousSessions === 0,
        }
      : null,
    security && security.weak > 0
      ? {
          id: "weak",
          label: `${security.weak} weak password${security.weak === 1 ? "" : "s"}`,
          ok: false,
        }
      : null,
    security && security.reused > 0
      ? {
          id: "reused",
          label: `${security.reused} reused password${security.reused === 1 ? "" : "s"}`,
          ok: false,
        }
      : null,
    security && security.breached > 0
      ? {
          id: "breached",
          label: `${security.breached} breached password${security.breached === 1 ? "" : "s"}`,
          ok: false,
        }
      : null,
  ].filter(Boolean) as Array<{ id: string; label: string; ok: boolean }>;

  const categories: Array<{
    label: string;
    to: string;
    icon: ReactNode;
    meta: string;
  }> = [
    {
      label: "Passwords",
      to: "/vault",
      icon: <KeyRound className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.passwords, "password"),
    },
    {
      label: "Documents",
      to: "/documents",
      icon: <FileUp className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.documents, "document"),
    },
    {
      label: "Cards",
      to: "/vault",
      icon: <CreditCard className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.cards, "card"),
    },
    {
      label: "2FA Codes",
      to: "/otp",
      icon: <ShieldCheck className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.otp, "code"),
    },
    {
      label: "Shared",
      to: "/shared",
      icon: <Share2 className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.shared, "share"),
    },
    {
      label: "Family Vault",
      to: "/teams",
      icon: <Users className="size-4" strokeWidth={1.75} />,
      meta: countMeta(counts?.family, "vault"),
    },
  ];

  const showContent = !loading && contentReady;

  return (
    <div className="h-full min-h-0 overflow-y-auto bg-[color:var(--canvas)] motion-safe:scroll-smooth">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 px-5 py-8 md:px-8 lg:flex-row lg:items-start lg:gap-12">
        <div className="min-w-0 flex-1 space-y-10">
          <header className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[1.75rem] font-semibold tracking-tight text-ink">
                Hey {greetingName}
              </h1>
              {hasScore ? (
                <span className="ns-fade-in inline-flex items-center rounded-full border border-hairline bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                  Security <AnimatedScore value={score ?? 0} />%
                </span>
              ) : null}
            </div>
            <p className="max-w-xl text-[15px] leading-relaxed text-ink-muted">
              Your digital life, in one secure vault.
            </p>
          </header>

          <section aria-label="Quick actions">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              <QuickAction
                label="Add Password"
                icon={<KeyRound className="size-[18px]" strokeWidth={1.75} />}
                primary
                onClick={() => openNew("password")}
              />
              <QuickAction
                label="Upload Document"
                icon={<FileUp className="size-[18px]" strokeWidth={1.75} />}
                onClick={() => void navigate({ to: "/documents" })}
              />
              <QuickAction
                label="Add Card"
                icon={<CreditCard className="size-[18px]" strokeWidth={1.75} />}
                onClick={() => openNew("card")}
              />
              <QuickAction
                label="Add 2FA"
                icon={<ShieldCheck className="size-[18px]" strokeWidth={1.75} />}
                onClick={() => void navigate({ to: "/otp" })}
              />
              <QuickAction
                label="Create Folder"
                icon={<FolderPlus className="size-[18px]" strokeWidth={1.75} />}
                onClick={() => void navigate({ to: "/documents" })}
              />
            </div>
          </section>

          <section aria-label="Vault overview" className="space-y-3">
            <h2 className="text-sm font-medium text-ink">Vault overview</h2>
            <div
              className={cn(
                "grid min-h-[148px] grid-cols-2 gap-2 sm:grid-cols-3",
                showContent && "ns-stagger",
              )}
            >
              {loading
                ? Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-[52px] animate-pulse rounded-xl border border-hairline bg-muted/70"
                    />
                  ))
                : categories.map((cat) => (
                    <Link
                      key={cat.label}
                      to={cat.to}
                      className="group flex items-center gap-3 rounded-xl border border-hairline bg-surface px-3.5 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
                    >
                      <span className="text-ink-muted transition-colors group-hover:text-brand">
                        {cat.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">
                          {cat.label}
                        </span>
                        <span className="block text-xs text-ink-faint">{cat.meta}</span>
                      </span>
                      <ChevronRight
                        className="size-4 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                    </Link>
                  ))}
            </div>
          </section>

          <section className="space-y-3" aria-labelledby="vault-activity-heading">
            <div className="flex items-end justify-between gap-3">
              <div className="space-y-1">
                <h2 id="vault-activity-heading" className="text-sm font-medium text-ink">
                  Your Vault Activity
                </h2>
                <p className="text-xs text-ink-faint">Recently accessed and added items.</p>
              </div>
              <Link
                to="/account/activity"
                className="text-xs font-medium text-brand transition-opacity hover:opacity-80"
              >
                View all
              </Link>
            </div>

            <div className="relative min-h-[220px] rounded-xl border border-hairline bg-surface">
              <div
                className={cn(
                  "ns-crossfade absolute inset-0",
                  loading ? "opacity-100" : "pointer-events-none opacity-0",
                )}
                aria-hidden={!loading}
              >
                <ActivitySkeleton />
              </div>

              <div
                className={cn("ns-crossfade relative", showContent ? "opacity-100" : "opacity-0")}
              >
                {error ? (
                  <div className="space-y-3 px-4 py-6">
                    <p className="text-sm text-ink-muted">{error}</p>
                    <button
                      type="button"
                      className="inline-flex h-8 items-center rounded-lg bg-brand px-3 text-xs font-medium text-brand-foreground"
                      onClick={() => void dashboardQuery.refetch()}
                    >
                      Retry
                    </button>
                  </div>
                ) : !data?.overview.recentlyUsed.length ? (
                  <p className="px-4 py-6 text-sm text-ink-muted">
                    No recent vault activity yet. Add a password or document to get started.
                  </p>
                ) : (
                  <ul className="ns-stagger">
                    {data.overview.recentlyUsed.map((item, index) => (
                      <ActivityRow
                        key={item.id}
                        item={item}
                        divided={index < data.overview.recentlyUsed.length - 1}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-8 lg:w-[280px] lg:pt-1">
          <section className="space-y-4" aria-labelledby="security-health-heading">
            <h2 id="security-health-heading" className="text-sm font-medium text-ink">
              Security Health
            </h2>

            <div className="relative min-h-[52px]">
              <div
                className={cn(
                  "ns-crossfade absolute inset-0",
                  loading ? "opacity-100" : "pointer-events-none opacity-0",
                )}
              >
                <div className="h-2 animate-pulse rounded-full bg-muted" />
              </div>

              {hasScore && showContent ? (
                <div className="ns-fade-in space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
                      <AnimatedScore value={score ?? 0} />%
                    </p>
                    <Link
                      to="/account/security"
                      className="text-xs font-medium text-brand hover:opacity-80"
                    >
                      Details
                    </Link>
                  </div>
                  <div
                    className="h-1 overflow-hidden rounded-full bg-[color:var(--brand-soft)]"
                    role="progressbar"
                    aria-valuenow={score}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Security score"
                  >
                    <div
                      className="ns-score-bar h-full rounded-full bg-brand"
                      style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {!loading && !hasScore ? (
                <p className="ns-fade-in text-sm text-ink-muted">Security summary unavailable.</p>
              ) : null}
            </div>

            {!loading && checklist.length > 0 ? (
              <ul className="ns-stagger space-y-2.5">
                {checklist.map((row) => (
                  <li key={row.id} className="flex items-start gap-2.5 text-sm text-ink">
                    <span
                      className={cn(
                        "mt-1.5 size-1.5 shrink-0 rounded-full",
                        row.ok ? "bg-brand" : "bg-[color:var(--warning)]",
                      )}
                      aria-hidden
                    />
                    <span className={row.ok ? "text-ink-muted" : "text-ink"}>{row.label}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {!loading && security && !security.twoFactorEnabled ? (
              <p className="ns-fade-in text-xs leading-relaxed text-ink-faint">
                Tip:{" "}
                <Link to="/account/security" className="font-medium text-brand hover:opacity-80">
                  Enable 2FA
                </Link>{" "}
                for stronger account protection.
              </p>
            ) : null}
          </section>

          <section className="space-y-3" aria-labelledby="devices-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="devices-heading" className="text-sm font-medium text-ink">
                Your Devices
              </h2>
              <Link
                to="/account/devices"
                className="text-xs font-medium text-brand hover:opacity-80"
              >
                Manage
              </Link>
            </div>

            <div className="relative min-h-[96px]">
              <div
                className={cn(
                  "ns-crossfade absolute inset-0 space-y-3",
                  loading ? "opacity-100" : "pointer-events-none opacity-0",
                )}
              >
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
              </div>

              {showContent ? (
                !data?.devices.length ? (
                  <p className="ns-fade-in text-sm text-ink-muted">No active sessions found.</p>
                ) : (
                  <ul className="ns-stagger divide-y divide-hairline rounded-xl border border-hairline bg-surface">
                    {data.devices.map((device) => (
                      <li key={device.id} className="flex items-center gap-3 px-3 py-3">
                        <span className="text-ink-muted">
                          <DeviceGlyph label={device.label} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{device.label}</p>
                          <p className="truncate text-xs text-ink-faint">{device.meta}</p>
                        </div>
                        {device.active ? (
                          <span className="text-[11px] font-medium text-ink-muted">Active</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function QuickAction({
  label,
  icon,
  onClick,
  primary = false,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25",
        "active:scale-[0.99] motion-reduce:active:scale-100",
        primary
          ? "border-brand/20 bg-brand text-white hover:bg-[color:var(--brand)]/92"
          : "border-hairline bg-surface text-ink hover:bg-muted/70",
      )}
    >
      <span className={cn("shrink-0", primary ? "text-white/90" : "text-ink-muted")}>{icon}</span>
      <span className="truncate text-[13px] font-medium leading-tight">{label}</span>
    </button>
  );
}

function ActivityRow({ item, divided }: { item: HomeActivityItem; divided: boolean }) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50",
        divided && "border-b border-hairline",
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center text-ink-muted">
        <ActivityGlyph category={item.category} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{item.title}</p>
        <p className="truncate text-xs text-ink-faint">
          {item.category}
          <span className="mx-1.5 text-ink-faint/70">·</span>
          {relativeTime(item.updatedAt)}
        </p>
      </div>
      <button
        type="button"
        className="grid size-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
        aria-label={`Actions for ${item.title}`}
      >
        <MoreHorizontal className="size-4" strokeWidth={1.75} />
      </button>
    </li>
  );
}

function ActivitySkeleton() {
  return (
    <div className="space-y-0 divide-y divide-hairline px-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <div className="size-8 animate-pulse rounded-md bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
