import type { ShareRecipient, ShareResourceType, ShareSummary } from "./types";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(normalizeEmail(value));
}

export function recipientLabel(recipient: {
  displayName?: string | null;
  email?: string | null;
}): string {
  const name = recipient.displayName?.trim();
  if (name) return name;
  return recipient.email?.trim() || "Recipient";
}

export function initials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function resourceTypeLabel(type: ShareResourceType | string): string {
  if (type === "document") return "Document";
  if (type === "card") return "Card";
  return "Vault item";
}

export function accessLabel(permissionLabel: string | undefined): string {
  const value = (permissionLabel || "").toLowerCase();
  if (value.includes("edit")) return "View & Edit";
  return "View";
}

export function formatShareDate(value: string | null | undefined, withTime = false): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function formatExpiry(expiresAt: string | null | undefined): string {
  if (!expiresAt) return "—";
  return formatShareDate(expiresAt);
}

export function isShareExpired(share: Pick<ShareSummary, "status" | "expiresAt">): boolean {
  if ((share.status || "").toLowerCase() === "expired") return true;
  if (!share.expiresAt) return false;
  const exp = new Date(share.expiresAt).getTime();
  return Number.isFinite(exp) && exp <= Date.now();
}

export function isShareRevoked(share: Pick<ShareSummary, "status" | "recipientStatus">): boolean {
  const status = (share.status || "").toLowerCase();
  const recipient = (share.recipientStatus || "").toLowerCase();
  return status === "revoked" || recipient === "revoked";
}

export function isPendingRequest(share: ShareSummary): boolean {
  return (share.recipientStatus || "").toLowerCase() === "pending" && !isShareExpired(share);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "";
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";
  const delta = Date.now() - then;
  const minutes = Math.round(delta / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatShareDate(value);
}

export function peopleLine(share: ShareSummary): string {
  if (share.recipientPreview.length > 0) {
    const base = share.recipientPreview.join(", ");
    return share.recipientOverflow > 0 ? `${base} +${share.recipientOverflow}` : base;
  }
  const names = share.recipients.map(recipientLabel).filter(Boolean);
  if (names.length === 0) return "No recipients";
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

export function visibleRecipients(recipients: ShareRecipient[]): ShareRecipient[] {
  return recipients.filter((r) => {
    const status = (r.status || "").toLowerCase();
    return status !== "declined";
  });
}
