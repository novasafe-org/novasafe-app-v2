import { ApiError } from "@/lib/api";

const SENSITIVE = /bearer|token|authorization|password|secret|storageKey/i;

function safeMessage(raw: string, fallback: string): string {
  const msg = raw.trim();
  if (!msg || SENSITIVE.test(msg)) return fallback;
  return msg;
}

export function shareErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (err instanceof ApiError) {
    const code = (err.code || "").trim().toUpperCase();
    const apiMessage = safeMessage(err.message || "", fallback);
    switch (code) {
      case "SHARE_EXPIRED":
        return "This share has expired.";
      case "ACCESS_REVOKED":
      case "SHARE_REVOKED":
        return "Access to this share was revoked.";
      case "SHARE_NOT_FOUND":
      case "INVALID_SHARE":
        return "This share is no longer available.";
      case "ITEM_NOT_FOUND":
        return apiMessage || "Item not found or you no longer have access.";
      case "ALREADY_SHARED":
        return apiMessage || "Already shared with this person. Revoke access first to share again.";
      case "CANNOT_SHARE_WITH_SELF":
        return "You cannot share an item with yourself.";
      case "INVALID_EMAILS":
        return "Enter at least one valid email.";
      case "TOO_MANY_RECIPIENTS":
        return apiMessage || "Too many recipients for one share.";
      case "INVALID_ITEM":
        return "Select at least one item to share.";
      case "NOT_A_RECIPIENT":
        return "You are not a recipient of this share.";
      case "PERMISSION_DENIED":
      case "FORBIDDEN":
        return "You do not have permission to do that.";
      case "UNAUTHENTICATED":
        return "Please sign in again.";
      case "NOVASAFE_SUBSCRIPTION_REQUIRED":
      case "NOVASAFE_SUBSCRIPTION_READ_ONLY":
      case "SHARE_FREE_RECIPIENT_CAP":
      case "SHARE_FREE_INCOMING_CAP":
      case "SHARE_RATE_LIMITED":
      case "SHARE_NOT_ALLOWED":
      case "SHARE_LIMIT_REACHED":
        return apiMessage || "Sharing is limited on your current plan.";
      default:
        break;
    }
    if (err.status === 401 || /missing session/i.test(err.message || "")) {
      return "Please sign in again.";
    }
    if (err.status === 403) return apiMessage || "You do not have permission to do that.";
    if (err.status === 404) return apiMessage || "This share is no longer available.";
    if (err.status === 410) return "This share has expired.";
    if (err.status === 429) return "Too many requests. Wait a moment and try again.";
    if (err.isServer()) return "The server could not complete that request. Try again.";
    return apiMessage;
  }
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (lower.includes("missing session") || lower.includes("authentication required")) {
      return "Please sign in again.";
    }
    if (
      lower.includes("network") ||
      lower.includes("failed to fetch") ||
      lower.includes("timeout")
    ) {
      return "Network error. Check your connection and try again.";
    }
    return safeMessage(err.message, fallback);
  }
  return fallback;
}

export function shareErrorCode(err: unknown): string | undefined {
  return err instanceof ApiError ? err.code : undefined;
}
