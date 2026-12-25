import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { TYPE_META, TYPE_LIST } from "@/lib/item-meta";
import { useVault } from "@/lib/vault-store";
import { generatePassword } from "@/lib/password";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  createVaultItemAction,
  listVaultFoldersAction,
  toActionMessage,
} from "@/lib/vault/server-actions";
import { CustomFieldsEditor } from "@/components/vault/item-sections";
import type { CustomField } from "@/lib/vault-types";
import { useQueryClient } from "@tanstack/react-query";
import { useUI } from "@/lib/ui-store";
import { categoryShowsUrl, vaultCategoryFieldsFor } from "@/lib/vault/category-fields";
import { isLikelyTotpSecret, normalizeTotpSecret } from "@/lib/vault/totp";
import {
  PendingAttachmentsPicker,
  uploadPendingAttachments,
  type PendingAttachment,
} from "@/components/vault/VaultAttachments";
import { VaultDashedAddButton } from "@/components/vault/VaultDashedAddButton";

const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;
const VAULT_FOLDERS_QUERY_KEY = ["vault", "folders"] as const;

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
  const [folderId, setFolderId] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [appPackage, setAppPackage] = useState("");
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [show2faEditor, setShow2faEditor] = useState(false);

  const fields = vaultCategoryFieldsFor(type);

  useEffect(() => {
    if (open) {
      const hinted =
        newItemType && newItemType in TYPE_META ? (newItemType as keyof typeof TYPE_META) : null;
      setStep(hinted ? "form" : "pick");
      setType(hinted ?? "password");
      setTitle("");
      setUsername("");
      setPassword("");
      setUrl("");
      setNotes("");
      setFolderId("");
      setMfaSecret("");
      setAppPackage("");
      setCustomFields([]);
      setPendingFiles([]);
      setCreating(false);
      setShow2faEditor(false);
      if (hinted) setNewItemType(null);
      void listVaultFoldersAction()
        .then((result) => setFolders(result.folders.map((f) => ({ id: f.id, name: f.name }))))
        .catch(() => setFolders([]));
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
    if (!username.trim() || !password.trim()) {
      toast.error(
        `Fill in ${fields[0]?.label ?? "the first field"} and ${fields[1]?.label ?? "the second field"}`,
      );
      return;
    }
    if (mfaSecret.trim() && !isLikelyTotpSecret(mfaSecret)) {
      toast.error("Enter a valid 2FA secret");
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
          folderId: folderId || null,
          mfaSecret: mfaSecret.trim() ? normalizeTotpSecret(mfaSecret) : undefined,
          appPackage: appPackage.trim() || undefined,
          customFields: customFields.filter((field) => field.name.trim()),
        },
      });
      if (pendingFiles.length > 0) {
        await uploadPendingAttachments(result.item.id, pendingFiles);
      }
      upsertItem(result.item);
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: VAULT_FOLDERS_QUERY_KEY });
      toast.success(`${TYPE_META[type].label} saved`);
      onClose();
      navigate({ to: "/vault" });
    } catch (err) {
      toast.error(toActionMessage(err));
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl glass-strong shadow-float animate-scale-in">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3">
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
            className="grid size-8 place-items-center rounded-lg hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        {step === "pick" ? (
          <div className="grid max-h-[70vh] grid-cols-2 gap-2 overflow-y-auto p-5 sm:grid-cols-3">
            {TYPE_LIST.map((t) => {
              const M = TYPE_META[t];
              const Icon = M.icon;
              return (
                <button
                  key={t}
                  disabled={creating}
                  onClick={() => {
                    setType(t);
                    setUsername("");
                    setPassword("");
                    setStep("form");
                  }}
                  className="group flex items-center gap-3 rounded-xl bg-surface p-3 text-left hairline transition hover:-translate-y-0.5 hover:shadow-float disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                >
                  <span className={`grid size-10 place-items-center rounded-xl ${M.tint}`}>
                    <Icon className="size-5" />
                  </span>
                  <span className="text-sm font-medium">{M.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="max-h-[74vh] space-y-0 overflow-y-auto px-5 py-4">
            <Field label="Item name *">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GitHub"
                className="input"
              />
            </Field>
            <Sep />
            {fields.map((field, index) => (
              <div key={field.key}>
                <Field label={field.label}>
                  {field.multiline ? (
                    <textarea
                      value={field.slot === "username" ? username : password}
                      onChange={(e) =>
                        field.slot === "username"
                          ? setUsername(e.target.value)
                          : setPassword(e.target.value)
                      }
                      rows={3}
                      className="input mono resize-none"
                    />
                  ) : (
                    <div className="flex gap-2">
                      <input
                        value={field.slot === "username" ? username : password}
                        onChange={(e) =>
                          field.slot === "username"
                            ? setUsername(e.target.value)
                            : setPassword(e.target.value)
                        }
                        type={field.obscure ? "password" : "text"}
                        className="input mono"
                      />
                      {field.showGenerator ? (
                        <button
                          type="button"
                          disabled={creating}
                          onClick={() => setPassword(generatePassword({ length: 20 }))}
                          className="h-10 shrink-0 rounded-lg bg-brand px-3 text-sm text-brand-foreground disabled:opacity-60"
                        >
                          Generate
                        </button>
                      ) : null}
                    </div>
                  )}
                </Field>
                {index < fields.length - 1 ? <Sep /> : null}
              </div>
            ))}
            {categoryShowsUrl(type) ? (
              <>
                <Sep />
                <Field label="Website">
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://"
                    className="input"
                  />
                </Field>
              </>
            ) : null}
            <Sep />
            <Field label="Linked app">
              <input
                value={appPackage}
                onChange={(e) => setAppPackage(e.target.value)}
                placeholder="Android package or iOS bundle ID"
                className="input"
              />
            </Field>
            <Sep />
            {show2faEditor ? (
              <Field label="2FA secret">
                <input
                  value={mfaSecret}
                  onChange={(e) => setMfaSecret(e.target.value)}
                  placeholder="Optional authenticator secret"
                  className="input mono"
                />
              </Field>
            ) : (
              <div className="py-3">
                <VaultDashedAddButton label="Add 2FA" onClick={() => setShow2faEditor(true)} />
              </div>
            )}
            <Sep />
            <Field label="Folder">
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="input"
              >
                <option value="">Personal</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </Field>
            <Sep />
            <Field label="Notes">
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input resize-none"
              />
            </Field>
            <Sep />
            <CustomFieldsEditor fields={customFields} onChange={setCustomFields} />
            <Sep />
            <PendingAttachmentsPicker files={pendingFiles} onChange={setPendingFiles} />

            <div className="mt-4 rounded-xl hairline bg-surface/60 p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-faint">
                Metadata
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-brand">Category</span>
                  <span className="font-medium">{TYPE_META[type].label}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-brand">Folder</span>
                  <span className="font-medium">
                    {folders.find((f) => f.id === folderId)?.name ?? "Personal"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4">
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
                  className="h-10 rounded-lg px-3 text-sm hairline disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void onCreate()}
                  disabled={creating}
                  className="inline-flex h-10 min-w-24 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground shadow-float disabled:cursor-not-allowed disabled:opacity-70"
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
      <style>{`.input{height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--hairline);background:var(--surface);font-size:14px;width:100%;max-width:28rem;outline:none;}.input:focus{box-shadow:0 0 0 3px color-mix(in oklab, var(--brand) 22%, transparent);border-color:transparent}textarea.input{height:auto;padding:10px 12px}select.input{max-width:28rem}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block py-2">
      <span className="mb-1 block text-[10px] font-bold text-ink-muted">{label}</span>
      {children}
    </label>
  );
}

function Sep() {
  return <div className="mx-1 h-px bg-hairline/70" />;
}
