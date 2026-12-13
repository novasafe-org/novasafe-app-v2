import type { LucideIcon } from "lucide-react";
import {
  CreditCard,
  Files,
  Home,
  KeyRound,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Archive,
  Building2,
  FileText,
  Shield,
  Star,
  User,
} from "lucide-react";

import { isFlagEnabled } from "./defaults";
import type { FeatureFlagKey } from "./types";

export type AppNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** When set, the item is hidden unless this flag is enabled. */
  flag?: FeatureFlagKey;
};

/** Home-first desktop IA matching the approved dashboard reference. */
export const DESKTOP_NAV_PRIMARY: AppNavItem[] = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/vault", label: "Vault", icon: KeyRound },
  { to: "/documents", label: "Documents", icon: Files, flag: "documents" },
  { to: "/vault", label: "Cards", icon: CreditCard },
  { to: "/otp", label: "2FA Codes", icon: ShieldCheck, flag: "otp" },
  { to: "/shared", label: "Sharing", icon: Share2, flag: "sharing" },
  { to: "/teams", label: "Family Vault", icon: Users, flag: "teams" },
];

export const DESKTOP_NAV_SYSTEM: AppNavItem[] = [
  { to: "/account/security", label: "Security", icon: ShieldAlert },
  { to: "/account/devices", label: "Devices", icon: Smartphone },
  { to: "/archive", label: "Trash", icon: Trash2 },
];

/** Legacy flat list kept for callers that expect a single array. */
export const DESKTOP_NAV: AppNavItem[] = [
  ...DESKTOP_NAV_PRIMARY,
  ...DESKTOP_NAV_SYSTEM,
  { to: "/favorites", label: "Favorites", icon: Star },
  { to: "/passkeys", label: "Passkeys", icon: KeyRound, flag: "passkeys" },
  { to: "/notes", label: "Secure Notes", icon: FileText, flag: "secure_notes" },
  { to: "/enterprise", label: "Enterprise", icon: Building2, flag: "enterprise" },
  { to: "/vault", label: "Vault", icon: Shield },
];

export const MOBILE_NAV: AppNavItem[] = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/vault", label: "Vault", icon: Shield },
  { to: "/otp", label: "Codes", icon: ShieldCheck, flag: "otp" },
  { to: "/documents", label: "Docs", icon: Files, flag: "documents" },
  { to: "/account/profile", label: "Me", icon: User },
];

export function filterNavByFlags(
  items: readonly AppNavItem[],
  flags: Record<string, boolean>,
): AppNavItem[] {
  return items.filter((item) => !item.flag || isFlagEnabled(flags, item.flag));
}
