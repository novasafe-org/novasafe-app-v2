import type { LucideIcon } from "lucide-react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

const dashedClass =
  "flex h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand bg-transparent text-xs font-bold text-brand transition-colors hover:bg-brand/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-60";

export function VaultDashedAddButton({
  label,
  icon: Icon = Plus,
  onClick,
  disabled,
  className,
}: {
  label: string;
  icon?: LucideIcon;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(dashedClass, className)}
    >
      <Icon className="size-[18px]" strokeWidth={1.75} />
      {label}
    </button>
  );
}

export function VaultDashedAddLabel({
  label,
  icon: Icon = Plus,
  disabled,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        dashedClass,
        "cursor-pointer",
        disabled && "pointer-events-none cursor-not-allowed opacity-60",
      )}
    >
      <Icon className="size-[18px]" strokeWidth={1.75} />
      {label}
      {children}
    </label>
  );
}
