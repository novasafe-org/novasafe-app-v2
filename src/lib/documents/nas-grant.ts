export type NasDownloadGrant = {
  url: string;
  expiresAt: string;
};

/** Browser may only fetch HMAC-signed NAS URLs — never a Bearer NAS token. */
export function isSafeNasGrantUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (url.username || url.password) return false;
    if (!url.pathname.includes("/files/signed/")) return false;
    const sig = url.searchParams.get("sig")?.trim() ?? "";
    const exp = url.searchParams.get("exp")?.trim() ?? "";
    if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
    if (!/^\d{10,12}$/.test(exp)) return false;
    if (url.searchParams.has("access_token") || url.searchParams.has("token")) return false;
    return true;
  } catch {
    return false;
  }
}
