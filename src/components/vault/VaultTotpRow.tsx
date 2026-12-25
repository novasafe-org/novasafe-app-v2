import { useEffect, useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { generateTotpCode, totpSecondsRemaining } from "@/lib/vault/totp";
import { FIELD_VALUE_INDENT, FieldLabel } from "@/lib/vault/field-label-icons";
import { cn } from "@/lib/utils";

export function VaultTotpRow({ secret }: { secret: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [hover, setHover] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const code = generateTotpCode(secret, now);
  const remaining = totpSecondsRemaining(now);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!code) {
    return <p className="text-xs text-ink-muted">This 2FA secret could not be read.</p>;
  }

  return (
    <div
      className="group pt-3.5"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="text-[11px] font-medium text-brand">
        <FieldLabel label="2FA code" />
      </div>
      <div
        className={cn(
          "mt-0.5 flex items-center gap-2 rounded-xl py-0.5 transition-colors",
          hover && "bg-muted/45",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 font-mono text-[15px] tracking-[0.2em]",
            FIELD_VALUE_INDENT,
          )}
        >
          {revealed ? code : "••• •••"}
        </span>
        <span className="text-[11px] tabular-nums text-ink-faint">{remaining}s</span>
        <span
          className={cn(
            "flex items-center gap-0.5 transition-opacity",
            hover ? "opacity-100" : "opacity-0",
          )}
        >
          <button
            type="button"
            aria-label={revealed ? "Hide code" : "Reveal code"}
            className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-muted/70"
            onClick={() => setRevealed((v) => !v)}
          >
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <button
            type="button"
            aria-label="Copy 2FA code"
            className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-muted/70"
            onClick={() => {
              void navigator.clipboard.writeText(code).then(() => toast.success("2FA code copied"));
            }}
          >
            <Copy className="size-3.5" />
          </button>
        </span>
      </div>
    </div>
  );
}
