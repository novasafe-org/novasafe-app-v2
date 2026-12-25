import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, KeyRound, Loader2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getClientSession } from "@/lib/auth";
import { listDocumentsWorkspaceAction } from "@/lib/documents/server-actions";
import { DOCUMENTS_QUERY_KEY } from "@/lib/documents/query-keys";
import { useFeatureFlag } from "@/lib/feature-flags";
import { TYPE_META } from "@/lib/item-meta";
import { SHARES_RECEIVED_QUERY_KEY, SHARES_SENT_QUERY_KEY } from "@/lib/sharing/query-keys";
import { shareErrorMessage } from "@/lib/sharing/errors";
import {
  initials,
  isValidEmail,
  normalizeEmail,
  recipientLabel,
  resourceTypeLabel,
} from "@/lib/sharing/format";
import { createSharesAction, resolveShareRecipientsAction } from "@/lib/sharing/server-actions";
import {
  SHARE_EXPIRY_DEFAULT_DAYS,
  SHARE_EXPIRY_PRESETS_DAYS,
  SHARE_MAX_RECIPIENTS,
  type ShareExpiryPresetDays,
  type SharePermissionValue,
  type ShareResourceRef,
} from "@/lib/sharing/types";
import { useUI } from "@/lib/ui-store";
import { listVaultItemsAction } from "@/lib/vault/server-actions";
import { VAULT_ITEMS_QUERY_KEY } from "@/lib/prefetch/app-shell-prefetch";
import { cn } from "@/lib/utils";

type RecipientChip = {
  email: string;
  displayName: string | null;
  isNovaSafeUser: boolean;
};

type Step = "compose" | "confirm";

export function ShareItemModal() {
  const queryClient = useQueryClient();
  const documentsEnabled = useFeatureFlag("documents");
  const { shareOpen, shareTargets, shareEditId, closeShare } = useUI();
  const sessionEmail = getClientSession()?.user.email?.toLowerCase() ?? "";

  const [step, setStep] = useState<Step>("compose");
  const [selected, setSelected] = useState<ShareResourceRef[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [recipients, setRecipients] = useState<RecipientChip[]>([]);
  const [permission, setPermission] = useState<SharePermissionValue>("viewer");
  const [expiresInDays, setExpiresInDays] =
    useState<ShareExpiryPresetDays>(SHARE_EXPIRY_DEFAULT_DAYS);

  const itemsQuery = useQuery({
    queryKey: VAULT_ITEMS_QUERY_KEY,
    queryFn: () => listVaultItemsAction({ data: {} }),
    enabled: shareOpen,
    staleTime: 60_000,
  });
  const docsQuery = useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => listDocumentsWorkspaceAction(),
    enabled: shareOpen && documentsEnabled,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!shareOpen) return;
    setStep("compose");
    setSelected(shareTargets);
    setPickerOpen(shareTargets.length === 0);
    setPickerQuery("");
    setEmailDraft("");
    setEmailError(null);
    setRecipients([]);
    setPermission("viewer");
    setExpiresInDays(SHARE_EXPIRY_DEFAULT_DAYS);
  }, [shareOpen, shareTargets]);

  const catalog = useMemo(() => {
    const vault = (itemsQuery.data?.items ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      resourceType: "vault_item" as const,
      category: TYPE_META[item.type]?.label ?? "Vault item",
    }));
    const docs = (docsQuery.data?.documents ?? []).map((doc) => ({
      id: doc.id,
      title: doc.title,
      resourceType: "document" as const,
      category: "Document",
    }));
    return [...vault, ...docs];
  }, [docsQuery.data?.documents, itemsQuery.data?.items]);

  const filteredCatalog = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const selectedIds = new Set(selected.map((item) => `${item.resourceType}:${item.id}`));
    return catalog
      .filter((item) => !selectedIds.has(`${item.resourceType}:${item.id}`))
      .filter(
        (item) =>
          !q || item.title.toLowerCase().includes(q) || item.category?.toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [catalog, pickerQuery, selected]);

  const createMutation = useMutation({
    mutationFn: () =>
      createSharesAction({
        data: {
          resources: selected.map((item) => ({
            id: item.id,
            title: item.title,
            resourceType: item.resourceType,
          })),
          recipientEmails: recipients.map((item) => item.email),
          permission,
          expiresInDays,
        },
      }),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: SHARES_SENT_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: SHARES_RECEIVED_QUERY_KEY }),
      ]);
      if (result.failures.length > 0) {
        toast.warning(
          `Shared ${result.shares.length} item${result.shares.length === 1 ? "" : "s"}. ${result.failures
            .map((failure) => `${resourceTypeLabel(failure.resourceType)}: ${failure.message}`)
            .join(" ")}`,
        );
      } else {
        toast.success(
          shareEditId
            ? "Access updated"
            : `Shared ${result.shares.length} item${result.shares.length === 1 ? "" : "s"}`,
        );
      }
      closeShare();
    },
    onError: (err) => {
      toast.error(shareErrorMessage(err, "Could not share these items."));
    },
  });

  const addEmail = async (raw: string) => {
    const email = normalizeEmail(raw);
    setEmailError(null);
    if (!email) return;
    if (!isValidEmail(email)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    if (sessionEmail && email === sessionEmail) {
      setEmailError("You cannot share an item with yourself.");
      return;
    }
    if (recipients.some((item) => item.email === email)) {
      setEmailError("That recipient is already added.");
      setEmailDraft("");
      return;
    }
    if (recipients.length >= SHARE_MAX_RECIPIENTS) {
      setEmailError(`You can share with at most ${SHARE_MAX_RECIPIENTS} recipients.`);
      return;
    }
    setResolving(true);
    try {
      const result = await resolveShareRecipientsAction({ data: { emails: [email] } });
      const resolved = result.recipients[0];
      setRecipients((prev) => [
        ...prev,
        {
          email: resolved?.email || email,
          displayName: resolved?.displayName ?? null,
          isNovaSafeUser: Boolean(resolved?.isNovaSafeUser),
        },
      ]);
      setEmailDraft("");
    } catch (err) {
      setEmailError(shareErrorMessage(err, "Could not look up that email."));
    } finally {
      setResolving(false);
    }
  };

  const canContinue =
    selected.length > 0 && recipients.length > 0 && !resolving && !createMutation.isPending;

  return (
    <Dialog open={shareOpen} onOpenChange={(open) => !open && closeShare()}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-2xl border-hairline bg-surface p-0 shadow-float">
        <DialogHeader className="border-b border-hairline px-5 py-4 text-left">
          <DialogTitle className="text-base font-semibold text-ink">
            {shareEditId ? "Edit access" : "Share Item"}
          </DialogTitle>
          <DialogDescription className="text-xs text-ink-muted">
            {step === "confirm"
              ? "Confirm recipients, access, and expiry before sharing."
              : "Share vault items and documents with one or more people."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-4">
          {step === "compose" ? (
            <>
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-ink-muted">Items</p>
                  {!shareEditId && (
                    <button
                      type="button"
                      onClick={() => setPickerOpen((open) => !open)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand"
                    >
                      <Plus className="size-3.5" />
                      Add items
                    </button>
                  )}
                </div>
                {selected.length === 0 ? (
                  <p className="rounded-xl hairline bg-muted/40 px-3 py-3 text-sm text-ink-muted">
                    Select at least one vault item or document.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selected.map((item) => (
                      <li
                        key={`${item.resourceType}:${item.id}`}
                        className="flex items-center gap-3 rounded-xl hairline bg-surface px-3 py-2"
                      >
                        <span className="grid size-8 place-items-center rounded-lg bg-brand-softer text-brand">
                          {item.resourceType === "document" ? (
                            <FileText className="size-4" />
                          ) : (
                            <KeyRound className="size-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">
                            {item.title}
                          </span>
                          <span className="block text-xs text-ink-muted">
                            {item.category || resourceTypeLabel(item.resourceType)}
                          </span>
                        </span>
                        {!shareEditId && (
                          <button
                            type="button"
                            aria-label={`Remove ${item.title}`}
                            onClick={() =>
                              setSelected((prev) =>
                                prev.filter(
                                  (row) =>
                                    !(row.id === item.id && row.resourceType === item.resourceType),
                                ),
                              )
                            }
                            className="grid size-7 place-items-center rounded-md text-ink-muted hover:bg-muted"
                          >
                            <X className="size-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {pickerOpen && !shareEditId && (
                  <div className="rounded-xl hairline bg-muted/30 p-2">
                    <label className="flex h-9 items-center gap-2 rounded-lg hairline bg-surface px-2">
                      <Search className="size-3.5 text-ink-faint" />
                      <input
                        value={pickerQuery}
                        onChange={(e) => setPickerQuery(e.target.value)}
                        placeholder="Search vault items and documents"
                        className="h-full flex-1 bg-transparent text-sm outline-none"
                      />
                    </label>
                    <div className="mt-2 max-h-40 overflow-y-auto">
                      {(itemsQuery.isLoading || docsQuery.isLoading) && (
                        <p className="px-2 py-3 text-xs text-ink-muted">Loading items…</p>
                      )}
                      {(itemsQuery.isError || docsQuery.isError) && (
                        <p className="px-2 py-3 text-xs text-destructive">
                          {shareErrorMessage(
                            itemsQuery.error || docsQuery.error,
                            "Could not load items to share.",
                          )}
                        </p>
                      )}
                      {!itemsQuery.isLoading &&
                        !docsQuery.isLoading &&
                        !itemsQuery.isError &&
                        !docsQuery.isError &&
                        filteredCatalog.length === 0 && (
                          <p className="px-2 py-3 text-xs text-ink-muted">No matching items.</p>
                        )}
                      {filteredCatalog.map((item) => (
                        <button
                          key={`${item.resourceType}:${item.id}`}
                          type="button"
                          onClick={() => setSelected((prev) => [...prev, item])}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left hover:bg-surface"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-ink">{item.title}</span>
                            <span className="block text-[11px] text-ink-muted">
                              {item.category}
                            </span>
                          </span>
                          <Plus className="size-3.5 text-brand" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <label className="block text-xs font-medium text-ink-muted" htmlFor="share-email">
                  Share with
                </label>
                <div className="flex min-h-10 items-center gap-2 rounded-lg hairline bg-surface px-3">
                  <input
                    id="share-email"
                    value={emailDraft}
                    onChange={(e) => {
                      setEmailDraft(e.target.value);
                      setEmailError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        void addEmail(emailDraft);
                      }
                      if (e.key === "Backspace" && !emailDraft && recipients.length > 0) {
                        setRecipients((prev) => prev.slice(0, -1));
                      }
                    }}
                    onBlur={() => {
                      if (emailDraft.trim()) void addEmail(emailDraft);
                    }}
                    placeholder="Enter email address or select a contact"
                    className="h-10 flex-1 bg-transparent text-sm outline-none"
                    autoComplete="off"
                  />
                  {resolving ? <Loader2 className="size-4 animate-spin text-ink-muted" /> : null}
                </div>
                {emailError ? (
                  <p className="text-xs text-destructive" role="alert">
                    {emailError}
                  </p>
                ) : (
                  <p className="text-xs text-ink-faint">Press Enter to add a recipient.</p>
                )}
                {recipients.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {recipients.map((recipient) => {
                      const label = recipientLabel(recipient);
                      return (
                        <span
                          key={recipient.email}
                          className="inline-flex items-center gap-1.5 rounded-full bg-brand-softer px-2 py-1 text-xs text-ink"
                        >
                          <span className="grid size-5 place-items-center rounded-full bg-brand text-[10px] font-semibold text-brand-foreground">
                            {initials(label)}
                          </span>
                          <span className="max-w-[12rem] truncate">
                            {recipient.isNovaSafeUser && recipient.displayName
                              ? recipient.displayName
                              : recipient.email}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${label}`}
                            onClick={() =>
                              setRecipients((prev) =>
                                prev.filter((item) => item.email !== recipient.email),
                              )
                            }
                            className="text-ink-muted hover:text-ink"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink-muted">Access permission</span>
                <select
                  value={permission}
                  onChange={(e) => setPermission(e.target.value as SharePermissionValue)}
                  className="h-10 w-full rounded-lg hairline bg-surface px-3 text-sm outline-none"
                >
                  <option value="viewer">View only</option>
                  <option value="editor">View & Edit</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink-muted">Expiry</span>
                <select
                  value={expiresInDays}
                  onChange={(e) =>
                    setExpiresInDays(Number(e.target.value) as ShareExpiryPresetDays)
                  }
                  className="h-10 w-full rounded-lg hairline bg-surface px-3 text-sm outline-none"
                >
                  {SHARE_EXPIRY_PRESETS_DAYS.map((days) => (
                    <option key={days} value={days}>
                      {days} day{days === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-start gap-2 text-sm text-ink-muted">
                <input type="checkbox" checked readOnly className="mt-0.5" />
                <span>
                  Notify recipients by email
                  <span className="mt-0.5 block text-xs text-ink-faint">
                    Invites are emailed automatically when a share is created.
                  </span>
                </span>
              </label>
            </>
          ) : (
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs font-medium text-ink-muted">Items</p>
                <ul className="mt-1 space-y-1">
                  {selected.map((item) => (
                    <li key={`${item.resourceType}:${item.id}`} className="text-ink">
                      {item.title}{" "}
                      <span className="text-ink-muted">
                        · {item.category || resourceTypeLabel(item.resourceType)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-muted">Recipients</p>
                <ul className="mt-1 space-y-1">
                  {recipients.map((recipient) => (
                    <li key={recipient.email}>
                      {recipient.isNovaSafeUser && recipient.displayName
                        ? `${recipient.displayName} · ${recipient.email}`
                        : recipient.email}
                    </li>
                  ))}
                </ul>
              </div>
              <p>
                <span className="text-ink-muted">Access: </span>
                {permission === "editor" ? "View & Edit" : "View only"}
              </p>
              <p>
                <span className="text-ink-muted">Expiry: </span>
                {expiresInDays} day{expiresInDays === 1 ? "" : "s"}
              </p>
              {shareEditId ? (
                <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-ink-muted">
                  Add at least one new recipient. The sharing API updates permission and expiry only
                  when new people are added to an existing share.
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-hairline px-5 py-3">
          <button
            type="button"
            onClick={() => (step === "confirm" ? setStep("compose") : closeShare())}
            className="h-10 rounded-lg hairline px-4 text-sm"
          >
            {step === "confirm" ? "Back" : "Cancel"}
          </button>
          {step === "compose" ? (
            <button
              type="button"
              disabled={!canContinue}
              onClick={() => setStep("confirm")}
              className={cn(
                "h-10 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground",
                !canContinue && "opacity-50",
              )}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground disabled:opacity-50"
            >
              {createMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Share
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
