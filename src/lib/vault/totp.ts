import * as OTPAuth from "otpauth";

export function normalizeTotpSecret(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isLikelyTotpSecret(raw: string): boolean {
  const secret = normalizeTotpSecret(raw);
  return /^[A-Z2-7]+=*$/.test(secret) && secret.replace(/=+$/, "").length >= 16;
}

export function generateTotpCode(secret: string, now = Date.now()): string | null {
  try {
    const totp = new OTPAuth.TOTP({
      secret: OTPAuth.Secret.fromBase32(normalizeTotpSecret(secret)),
      digits: 6,
      period: 30,
    });
    return totp.generate({ timestamp: now });
  } catch {
    return null;
  }
}

export function totpSecondsRemaining(now = Date.now()): number {
  return 30 - (Math.floor(now / 1000) % 30);
}
