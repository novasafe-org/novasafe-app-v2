import { useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { CustomField, CustomFieldType, PasswordHistoryEntry } from "@/lib/vault-types";
import { FIELD_VALUE_INDENT, FieldLabel } from "@/lib/vault/field-label-icons";
import { VaultDashedAddButton } from "@/components/vault/VaultDashedAddButton";
import { cn } from "@/lib/utils";

export const formatHistoryDate = (ts: number) =>
  new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function useCopyAction() {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (value: string, key: string, label = "Value") => {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    });
  };

  return { copy, copied };
}

const editorInputClass =
  "h-10 w-full rounded-[10px] border border-hairline bg-[color:var(--canvas)] px-2.5 text-[12px] font-medium outline-none focus:border-transparent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--brand)_22%,transparent)]";

const FIELD_TYPES: { value: CustomFieldType; label: string }[] = [
  { value: "TEXT", label: "Text" },
  { value: "PASSWORD", label: "Secret" },
  { value: "URL", label: "URL" },
  { value: "EMAIL", label: "Email" },
  { value: "PHONE", label: "Phone" },
  { value: "NUMBER", label: "Number" },
  { value: "MULTILINE", label: "Multiline" },
  { value: "DATE", label: "Date" },
];

const SectionShell = ({
  label,
  icon,
  action,
  hideHeader = false,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  hideHeader?: boolean;
  children: React.ReactNode;
}) => (
  <div>
    {hideHeader ? null : (
      <div className="mb-1.5 flex items-center justify-between px-0.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
          {icon}
          <FieldLabel label={label} />
        </p>
        {action}
      </div>
    )}
    <div className="overflow-hidden">{children}</div>
  </div>
);

const Divider = () => <div className="h-px w-full bg-hairline" />;

const StatusBadge = ({ active }: { active: boolean }) => (
  <span
    className={cn(
      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
      active ? "bg-success/10 text-success" : "bg-muted text-ink-muted",
    )}
  >
    {active ? "Current" : "Previous"}
  </span>
);

export function CustomFieldsSection({
  fields,
  onAddField,
  onDeleteField,
  hideHeader = false,
}: {
  fields: CustomField[];
  onAddField?: () => void;
  onDeleteField?: (fieldId: string) => void;
  hideHeader?: boolean;
}) {
  if (fields.length === 0 && !onAddField) return null;

  return (
    <SectionShell
      label="Custom Fields"
      hideHeader={hideHeader}
      action={
        onAddField ? (
          <button
            type="button"
            onClick={onAddField}
            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-brand transition hover:opacity-80"
          >
            <Plus className="h-3 w-3" /> Add Field
          </button>
        ) : undefined
      }
    >
      {fields.length === 0 ? (
        <p className="px-3 py-3 text-[12.5px] text-ink-muted">No custom fields added.</p>
      ) : (
        fields.map((field, i) => (
          <div key={field.id}>
            {i > 0 && <Divider />}
            <CustomFieldRow field={field} onDelete={onDeleteField} />
          </div>
        ))
      )}
    </SectionShell>
  );
}

function CustomFieldRow({
  field,
  onDelete,
}: {
  field: CustomField;
  onDelete?: (fieldId: string) => void;
}) {
  const { copy, copied } = useCopyAction();
  const [revealed, setRevealed] = useState(false);
  const copyKey = `cf-${field.id}`;
  const fieldType = (field.type || "TEXT").toUpperCase();
  const isUrl = fieldType === "URL" || /^https?:\/\//i.test(field.value);

  if (field.isSensitive || fieldType === "PASSWORD") {
    return (
      <div className="group py-2.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[11px] font-medium text-brand">
            <FieldLabel label={field.name} custom />
          </p>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <p
            className={`min-w-0 flex-1 truncate font-mono text-[15px] font-medium tracking-wide ${FIELD_VALUE_INDENT}`}
          >
            {revealed ? field.value : "••••••••••••••••"}
          </p>
          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={() => setRevealed((r) => !r)}
              aria-label={revealed ? "Hide value" : "Reveal value"}
              className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted"
            >
              {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => copy(field.value, copyKey, field.name)}
              aria-label={`Copy ${field.name}`}
              className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted"
            >
              {copied === copyKey ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(field.id)}
                aria-label="Delete field"
                className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group flex w-full items-center gap-3 py-2.5 text-left">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-brand">
          <FieldLabel label={field.name} custom />
        </p>
        <p className={`mt-0.5 truncate text-[15px] font-medium ${FIELD_VALUE_INDENT}`}>
          {field.value}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        {isUrl && (
          <button
            type="button"
            onClick={() => window.open(field.value, "_blank", "noopener,noreferrer")}
            className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-muted hover:text-brand"
            aria-label="Open link"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => copy(field.value, copyKey, field.name)}
          className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-muted hover:text-ink"
          aria-label={`Copy ${field.name}`}
        >
          {copied === copyKey ? (
            <Check className="h-3.5 w-3.5 text-success" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(field.id)}
            aria-label="Delete field"
            className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-muted hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function PasswordHistorySection({
  entries,
  collapsible = true,
  defaultOpen = false,
  onDeleteEntry,
}: {
  entries: PasswordHistoryEntry[];
  collapsible?: boolean;
  defaultOpen?: boolean;
  onDeleteEntry?: (id: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);

  if (!entries.some((entry) => !entry.active)) return null;

  return (
    <div className="overflow-hidden rounded-[17px] border border-hairline bg-surface">
      <button
        type="button"
        onClick={() => collapsible && setOpen((o) => !o)}
        className={cn(
          "flex w-full items-center gap-3 px-3.5 py-3.5 text-left",
          collapsible && "cursor-pointer",
        )}
        disabled={!collapsible}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/12 text-brand">
          <History className="size-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-ink">Password History</span>
          <span className="mt-0.5 block text-[11px] font-medium text-ink-muted">
            {entries.length} version{entries.length === 1 ? "" : "s"} • Encrypted & secure
          </span>
        </span>
        {collapsible && (
          <ChevronDown className={cn("h-5 w-5 text-ink-muted transition", open && "rotate-180")} />
        )}
      </button>
      {open && (
        <div className="border-t border-hairline">
          {entries.map((entry, i) => (
            <div key={entry.id}>
              {i > 0 && <Divider />}
              <PasswordHistoryRow entry={entry} onDelete={onDeleteEntry} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PasswordHistoryRow({
  entry,
  onDelete,
}: {
  entry: PasswordHistoryEntry;
  onDelete?: (id: string) => void;
}) {
  const { copy, copied } = useCopyAction();
  const [revealed, setRevealed] = useState(false);
  const copyKey = `ph-${entry.id}`;

  return (
    <div className="group px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium text-brand">
          Created on {formatHistoryDate(entry.createdAt)}
        </p>
        <StatusBadge active={entry.active} />
      </div>
      <p className="mt-1.5 font-mono text-[13px] tracking-wide">
        {revealed ? entry.password : "•••••••••••••••"}
      </p>
      <div className="mt-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          aria-label={revealed ? "Hide password" : "Reveal password"}
          className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted"
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => copy(entry.password, copyKey, "Password")}
          aria-label="Copy password"
          className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted"
        >
          {copied === copyKey ? (
            <Check className="h-3.5 w-3.5 text-success" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
        {!entry.active && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            aria-label="Delete password version"
            className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-muted hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function CustomFieldsEditor({
  fields,
  onChange,
  appearance = "form",
}: {
  fields: CustomField[];
  onChange: (fields: CustomField[]) => void;
  appearance?: "form" | "record";
}) {
  const addField = () => {
    onChange([
      ...fields,
      { id: crypto.randomUUID(), name: "", value: "", isSensitive: false, type: "TEXT" },
    ]);
  };

  const updateField = (id: string, patch: Partial<CustomField>) => {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const removeField = (id: string) => {
    const field = fields.find((entry) => entry.id === id);
    if (field?.name && !confirm(`Delete "${field.name}"?`)) return;
    onChange(fields.filter((f) => f.id !== id));
  };

  const record = appearance === "record";

  return (
    <div className={record ? "space-y-0" : "space-y-2.5"}>
      <div className={record ? "mb-1" : "px-1"}>
        <p
          className={
            record
              ? "text-[11px] font-semibold uppercase tracking-wide text-ink-faint"
              : "text-[13px] font-bold text-ink"
          }
        >
          Custom fields
        </p>
        {record ? null : (
          <p className="mt-0.5 text-[10px] font-medium text-ink-muted">
            Add additional information to this item.
          </p>
        )}
      </div>
      {fields.map((field, index) => (
        <div key={field.id}>
          {appearance === "record" && index > 0 ? <Divider /> : null}
          <CustomFieldEditCard
            index={index}
            field={field}
            appearance={appearance}
            onChange={(patch) => updateField(field.id, patch)}
            onRemove={() => removeField(field.id)}
          />
        </div>
      ))}
      <div className={record && fields.length > 0 ? "pt-2" : undefined}>
        <VaultDashedAddButton label="Add custom field" onClick={addField} />
      </div>
    </div>
  );
}

function isSecretCustomField(field: CustomField) {
  const type = (field.type || "TEXT").toUpperCase();
  return field.isSensitive || type === "PASSWORD" || type === "SECRET";
}

const recordInputClass =
  "w-full border-0 bg-transparent px-0 py-0.5 text-[15px] font-medium text-ink outline-none placeholder:text-ink-faint";

function CustomFieldEditCard({
  index,
  field,
  onChange,
  onRemove,
  appearance = "form",
}: {
  index: number;
  field: CustomField;
  onChange: (patch: Partial<CustomField>) => void;
  onRemove: () => void;
  appearance?: "form" | "record";
}) {
  const [revealed, setRevealed] = useState(false);
  const type = (field.type || "TEXT").toUpperCase();
  const secret = isSecretCustomField(field);
  const multiline = type === "MULTILINE";
  const record = appearance === "record";
  const inputClass = record ? recordInputClass : editorInputClass;

  const typeSelect = (
    <select
      value={FIELD_TYPES.some((option) => option.value === type) ? type : "TEXT"}
      onChange={(e) => {
        const next = e.target.value as CustomFieldType;
        onChange({
          type: next,
          isSensitive: next === "PASSWORD",
        });
        setRevealed(false);
      }}
      className={cn(
        inputClass,
        record && "w-auto appearance-none bg-transparent text-[11px] text-ink-muted",
      )}
      aria-label="Field type"
    >
      {FIELD_TYPES.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );

  if (record) {
    return (
      <div className="py-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-medium text-brand">
            <FieldLabel label="" custom />
            <input
              value={field.name}
              onChange={(e) => onChange({ name: e.target.value })}
              placeholder="Field name"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[11px] font-medium text-brand outline-none placeholder:text-ink-faint"
              aria-label="Field label"
            />
          </label>
          <div className="flex shrink-0 items-center gap-1">
            {typeSelect}
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove field ${index + 1}`}
              className="grid size-7 place-items-center rounded-md text-destructive transition hover:bg-destructive/10"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>
        <label className="mt-0.5 block">
          {multiline ? (
            <textarea
              value={field.value}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder="Enter a value"
              rows={3}
              className={cn(inputClass, FIELD_VALUE_INDENT, "min-h-[4.5rem] resize-none")}
            />
          ) : (
            <span className={cn("relative block", FIELD_VALUE_INDENT)}>
              <input
                value={field.value}
                onChange={(e) => onChange({ value: e.target.value })}
                placeholder="Enter a value"
                type={secret && !revealed ? "password" : "text"}
                className={cn(inputClass, secret && "pr-9")}
              />
              {secret ? (
                <button
                  type="button"
                  onClick={() => setRevealed((value) => !value)}
                  aria-label={revealed ? "Hide value" : "Reveal value"}
                  className="absolute right-0 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-ink-faint hover:text-ink"
                >
                  {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              ) : null}
            </span>
          )}
        </label>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <p className="text-[11px] font-bold text-ink-muted">{`Field ${index + 1}`}</p>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove field ${index + 1}`}
          className="grid size-7 place-items-center rounded-md text-destructive transition hover:bg-destructive/10"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,3fr)] gap-2">
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold text-ink-muted">Label</span>
          <input
            value={field.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="e.g. Customer ID"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold text-ink-muted">Type</span>
          {typeSelect}
        </label>
      </div>
      <label className="mt-2 block">
        <span className="mb-1 block text-[10px] font-bold text-ink-muted">Value</span>
        {multiline ? (
          <textarea
            value={field.value}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder="Enter a value"
            rows={3}
            className={cn(inputClass, "h-auto resize-none py-2.5")}
          />
        ) : (
          <span className="relative block">
            <input
              value={field.value}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder="Enter a value"
              type={secret && !revealed ? "password" : "text"}
              className={cn(inputClass, secret && "pr-9")}
            />
            {secret ? (
              <button
                type="button"
                onClick={() => setRevealed((value) => !value)}
                aria-label={revealed ? "Hide value" : "Reveal value"}
                className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-ink-faint hover:text-ink"
              >
                {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            ) : null}
          </span>
        )}
      </label>
    </div>
  );
}
