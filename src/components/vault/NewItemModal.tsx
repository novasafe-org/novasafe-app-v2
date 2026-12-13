import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { TYPE_META, TYPE_LIST } from "@/lib/item-meta";
import { useVault } from "@/lib/vault-store";
import { generatePassword } from "@/lib/password";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { createVaultItemAction, toActionMessage } from "@/lib/vault/server-actions";
import { CustomFieldsEditor } from "@/components/vault/item-sections";
import type { CustomField } from "@/lib/vault-types";
import { useQueryClient } from "@tanstack/react-query";
import { useUI } from "@/lib/ui-store";

const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;

export function NewItemModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const upsertItem = useVault((s) => s.upsertItem);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const newItemType = useUI((s) => s.newItemType);
  const setNewItemType = useUI((s) => s.setNewItemType);
  const [step, setStep] = useState<"pick" | "form">("pick");
  const [type, setType] = useState<keyof typeof TYPE_META>("password");
  const [title, setTitle] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) {
      const hinted =
        newItemType && newItemType in TYPE_META
          ? (newItemType as keyof typeof TYPE_META)
          : null;
      setStep(hinted ? "form" : "pick");
      setType(hinted ?? "password");
      setTitle("");
      setUsername("");
      setPassword("");
      setUrl("");
      setNotes("");
      setCustomFields([]);
      setCreating(false);
      if (hinted) setNewItemType(null);
    }
  }, [open, newItemType, setNewItemType]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !creating) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, creating]);

  if (!open) return null;

  const onCreate = async () => {
    if (creating) return;
    if (!title.trim()) {
      toast.error("Give the item a name");
      return;
    }
    setCreating(true);
    try {
      const result = await createVaultItemAction({
        data: {
          type,
          title: title.trim(),
          username,
          password,
          url,
          notes,
          customFields: customFields.filter((field) => field.name.trim()),
        },
      });
      upsertItem(result.item);
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
      toast.success(`${TYPE_META[type].label} saved`);
      onClose();
      navigate({ to: "/vault" });
    } catch (err) {
      toast.error(toActionMessage(err));
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-ink/30 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-2xl glass-strong rounded-2xl shadow-float overflow-hidden animate-scale-in">
        <div className="flex items-center justify-between px-5 py-3 border-b border-hairline">
          <div>
            <div className="text-sm font-semibold">
              {step === "pick" ? "New item" : `New ${TYPE_META[type].label}`}
            </div>
            <div className="text-xs text-ink-muted">
              {step === "pick" ? "Choose a category" : "Fill in the details"}
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={creating}
            className="size-8 rounded-lg hover:bg-muted grid place-items-center"
          >
            <X className="size-4" />
          </button>
        </div>

        {step === "pick" ? (
          <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TYPE_LIST.map((t) => {
              const M = TYPE_META[t];
              const Icon = M.icon;
              return (
                <button
                  key={t}
                  disabled={creating}
                  onClick={() => {
                    setType(t);
                    setStep("form");
                  }}
                  className="group flex items-center gap-3 p-3 rounded-xl hairline hover:shadow-float hover:-translate-y-0.5 transition text-left bg-surface disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                >
                  <span className={`size-10 rounded-xl grid place-items-center ${M.tint}`}>
                    <Icon className="size-5" />
                  </span>
                  <span className="text-sm font-medium">{M.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="p-5 space-y-3">
            <Field label="Name">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GitHub"
                className="input"
              />
            </Field>
            {["password", "apikey", "wifi", "server", "ssh", "license", "database"].includes(
              type,
            ) && (
              <>
                <Field label="Username">
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="input"
                  />
                </Field>
                <Field label="Password / secret">
                  <div className="flex gap-2">
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input flex-1 mono"
                    />
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() => setPassword(generatePassword({ length: 20 }))}
                      className="h-10 px-3 rounded-lg bg-brand text-brand-foreground text-sm disabled:opacity-60"
                    >
                      Generate
                    </button>
                  </div>
                </Field>
              </>
            )}
            {["password", "apikey", "server", "wifi"].includes(type) && (
              <Field label="URL">
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://"
                  className="input"
                />
              </Field>
            )}
            <Field label="Notes">
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input resize-none"
              />
            </Field>

            <CustomFieldsEditor fields={customFields} onChange={setCustomFields} />

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => setStep("pick")}
                disabled={creating}
                className="text-sm text-ink-muted hover:text-ink"
              >
                ← Change type
              </button>
              <div className="flex gap-2">
                <button
                  onClick={onClose}
                  disabled={creating}
                  className="h-10 px-3 rounded-lg hairline text-sm disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  onClick={onCreate}
                  disabled={creating}
                  className="h-10 min-w-24 px-4 rounded-lg bg-brand text-brand-foreground text-sm font-medium shadow-float inline-flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {creating ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <style>{`.input{height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--hairline);background:var(--surface);font-size:14px;width:100%;outline:none;}.input:focus{box-shadow:0 0 0 3px color-mix(in oklab, var(--brand) 22%, transparent);border-color:transparent}textarea.input{height:auto;padding:10px 12px}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-ink-muted mb-1.5">{label}</span>
      {children}
    </label>
  );
}
