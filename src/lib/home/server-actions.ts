import { createServerFn } from "@tanstack/react-start";

import { dashboardApi, settingsApi, vaultApi } from "@/lib/api";
import { readSessionToken } from "@/lib/auth/session.server";

export type HomeActivityItem = {
  id: string;
  title: string;
  category: string;
  updatedAt?: string;
};

export type HomeDeviceItem = {
  id: string;
  label: string;
  meta: string;
  isCurrent: boolean;
  active: boolean;
};

/** Per-category vault counts. `null` = no backend source wired yet. */
export type HomeCategoryCounts = {
  passwords: number;
  cards: number;
  notes: number;
  documents: number;
  otp: number | null;
  shared: number | null;
  family: number | null;
};

export type HomeDashboardData = {
  ok: true;
  firstName: string;
  overview: {
    totalItems: number;
    recentlyUsed: HomeActivityItem[];
  };
  counts: HomeCategoryCounts;
  security: {
    score: number;
    weak: number;
    reused: number;
    breached: number;
    total: number;
    twoFactorEnabled: boolean;
    hasPassword: boolean;
    suspiciousSessions: number;
  };
  devices: HomeDeviceItem[];
};

export type HomeDashboardResult =
  | HomeDashboardData
  | { ok: false; message: string };

function categoryLabel(raw?: string): string {
  const value = (raw || "item").toLowerCase();
  if (value.includes("pass") || value === "login") return "Password";
  if (value.includes("doc") || value.includes("file")) return "Document";
  if (value.includes("card")) return "Card";
  if (value.includes("otp") || value.includes("totp") || value.includes("authenticator")) {
    return "2FA";
  }
  if (value.includes("note")) return "Note";
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Item";
}

function deviceLabel(session: {
  isCurrent: boolean;
  deviceName?: string;
  parsedDevice?: { displayName?: string; platform?: string; browser?: string; os?: string };
}): string {
  if (session.isCurrent) return "This Device";
  return (
    session.parsedDevice?.displayName ||
    session.deviceName ||
    session.parsedDevice?.platform ||
    "Device"
  );
}

function deviceMeta(session: {
  isCurrent: boolean;
  platform?: string;
  parsedDevice?: { platform?: string; browser?: string; os?: string };
}): string {
  const platform = session.parsedDevice?.platform || session.platform || "Unknown";
  const browser = session.parsedDevice?.browser;
  const os = session.parsedDevice?.os;
  if (session.isCurrent && browser) return `${os || platform} · ${browser}`;
  if (browser) return `${platform} · ${browser}`;
  return platform;
}

function emptyCounts(): HomeCategoryCounts {
  return {
    passwords: 0,
    cards: 0,
    notes: 0,
    documents: 0,
    otp: null,
    shared: null,
    family: null,
  };
}

function countsFromVaultItems(
  items: Array<{ type?: string; category?: string }>,
): HomeCategoryCounts {
  const counts = emptyCounts();
  let otpSeen = 0;
  let otpPresent = false;

  for (const item of items) {
    const raw = `${item.type || ""} ${item.category || ""}`.toLowerCase();
    if (raw.includes("pass") || raw === "login" || item.type === "password") {
      counts.passwords += 1;
      continue;
    }
    if (raw.includes("card") || item.type === "card") {
      counts.cards += 1;
      continue;
    }
    if (raw.includes("doc") || raw.includes("file") || item.type === "document") {
      counts.documents += 1;
      continue;
    }
    if (raw.includes("note") || item.type === "note") {
      counts.notes += 1;
      continue;
    }
    if (
      raw.includes("otp") ||
      raw.includes("totp") ||
      raw.includes("authenticator") ||
      item.type === "otp"
    ) {
      otpPresent = true;
      otpSeen += 1;
    }
  }

  counts.otp = otpPresent ? otpSeen : null;
  return counts;
}

const localBypassModules = import.meta.glob<{
  isLocalAuthBypassEnabled?: () => boolean;
  getLocalDevHomeDashboard?: () => HomeDashboardData;
}>("../auth/local-dev-bypass.local.ts", { eager: true });

/** Aggregates overview + security + sessions + vault type counts for Home. */
export const loadHomeDashboardAction = createServerFn({ method: "GET" }).handler(
  async (): Promise<HomeDashboardResult> => {
    const token = readSessionToken();

    // Prefer live APIs whenever a session cookie exists.
    // Local bypass mock only when there is no token (UI preview without auth).
    if (!token) {
      if (import.meta.env.DEV) {
        const bypass = Object.values(localBypassModules)[0];
        if (bypass?.isLocalAuthBypassEnabled?.() && bypass.getLocalDevHomeDashboard) {
          return bypass.getLocalDevHomeDashboard();
        }
      }
      return { ok: false, message: "Missing session. Please sign in again." };
    }

    try {
      const [overviewRes, securityRes, settingsRes, sessionsRes, vaultRes] =
        await Promise.all([
          dashboardApi.getOverview(token),
          dashboardApi.getSecuritySummary(token),
          settingsApi.getSettings(token),
          settingsApi.getSessions(token),
          vaultApi.listItems(token, { page: 1, limit: 200 }).catch(() => null),
        ]);

      const overview = overviewRes.data;
      const security = securityRes.data;
      const settings = settingsRes.settings;
      const sessions = sessionsRes.sessions || [];
      const vaultItems = vaultRes?.data || [];

      const recentlyUsed: HomeActivityItem[] = (overview.recentlyUsed || [])
        .slice(0, 8)
        .map((item) => ({
          id: item.id,
          title: item.title?.trim() || "Untitled item",
          category: categoryLabel(item.category),
          updatedAt: item.updatedAt,
        }));

      const devices: HomeDeviceItem[] = sessions
        .slice()
        .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent))
        .slice(0, 4)
        .map((session) => ({
          id: session.id,
          label: deviceLabel(session),
          meta: deviceMeta(session),
          isCurrent: !!session.isCurrent,
          active: session.activityState === "recently_active" || !!session.isCurrent,
        }));

      return {
        ok: true,
        firstName: "",
        overview: {
          totalItems: overview.totalItems ?? vaultItems.length,
          recentlyUsed,
        },
        counts: countsFromVaultItems(vaultItems),
        security: {
          score: Math.max(0, Math.min(100, Math.round(security.score ?? 0))),
          weak: security.weak ?? 0,
          reused: security.reused ?? 0,
          breached: security.breached ?? 0,
          total: security.total ?? overview.totalItems ?? 0,
          twoFactorEnabled: !!settings.twoFactorEnabled,
          hasPassword: !!settings.hasPassword,
          suspiciousSessions: sessionsRes.securityOverview?.suspiciousSessions ?? 0,
        },
        devices,
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Couldn't load your home dashboard right now.",
      };
    }
  },
);
