import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  Pencil,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { shareDetailQueryKey, SHARES_SENT_QUERY_KEY } from "@/lib/sharing/query-keys";
import { shareErrorMessage } from "@/lib/sharing/errors";
import {
  accessLabel,
  formatExpiry,
  formatShareDate,
  initials,
  isShareExpired,
  isShareRevoked,
  recipientLabel,
  resourceTypeLabel,
  visibleRecipients,
} from "@/lib/sharing/format";
import {
  getShareDetailAction,
  revokeShareAllAction,
  revokeShareRecipientAction,
} from "@/lib/sharing/server-actions";
import type { ShareRecipient, ShareSummary } from "@/lib/sharing/types";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

export function SharedItemDetail({ share, onBack }: { share: ShareSummary; onBack: () => void }) {
  const queryClient = useQueryClient();
  const openShareEdit = useUI((s) => s.openShareEdit);
  const [confirm, setConfirm] = useState<
    { kind: "all" } | { kind: "recipient"; recipient: ShareRecipient } | null
  >(null);

  const detailQuery = useQuery({
    queryKey: shareDetailQueryKey(share.id),
    queryFn: () => getShareDetailAction({ data: { shareId: share.id, shareIds: share.shareIds } }),
  });

  const detail = detailQuery.data?.share ?? share;
  const recipients = visibleRecipients(detail.recipients);
  const expired = isShareExpired(detail);
  const revoked = isShareRevoked(detail);
  const statusLabel = revoked ? "Revoked" : expired ? "Expired" : "Active";

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SHARES_SENT_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: shareDetailQueryKey(share.id) }),
    ]);
  };

  const revokeRecipient = useMutation({
    mutationFn: (recipient: ShareRecipient) =>
      revokeShareRecipientAction({
        data: {
          shareId: share.id,
          shareIds: share.shareIds,
          recipientId: recipient.id || recipient.email,
        },
      }),
    onSuccess: async () => {
      toast.success("Access revoked");
      setConfirm(null);
      await refresh();
    },
    onError: (err) => toast.error(shareErrorMessage(err, "Could not revoke access.")),
  });

  const revokeAll = useMutation({
    mutationFn: () =>
      revokeShareAllAction({ data: { shareId: share.id, shareIds: share.shareIds } }),
    onSuccess: async () => {
      toast.success("All access revoked");
      setConfirm(null);
      await refresh();
    },
    onError: (err) => toast.error(shareErrorMessage(err, "Could not revoke this share.")),
  });

  return (
    <div className="h-full overflow-y-auto p-6 no-scrollbar">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-2 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" />
        Shared Item
      </button>

      {detailQuery.isError ? (
        <div className="rounded-2xl hairline bg-surface p-6 text-sm text-destructive">
          {shareErrorMessage(detailQuery.error, "Could not load this share.")}
        </div>
      ) : (
        <div className="rounded-2xl hairline bg-surface p-5 shadow-float">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-softer text-brand">
                {detail.resourceType === "document" ? (
                  <FileText className="size-5" />
                ) : (
                  <KeyRound className="size-5" />
                )}
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold text-ink">{detail.itemName}</h1>
                <p className="text-sm text-ink-muted">
                  {resourceTypeLabel(detail.resourceType)} · Shared by you
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={revoked || expired || !detail.resourceId}
                onClick={() => {
                  if (!detail.resourceId) return;
                  openShareEdit({
                    shareId: detail.id,
                    shareIds: detail.shareIds,
                    resource: {
                      id: detail.resourceId,
                      title: detail.itemName,
                      resourceType: detail.resourceType,
                      category: resourceTypeLabel(detail.resourceType),
                    },
                  });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg hairline px-3 text-sm disabled:opacity-50"
              >
                <Pencil className="size-3.5" />
                Edit Access
              </button>
              <button
                type="button"
                disabled={revoked || revokeAll.isPending}
                onClick={() => setConfirm({ kind: "all" })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                <ShieldOff className="size-3.5" />
                Revoke
              </button>
            </div>
          </div>

          {detailQuery.isLoading ? (
            <div className="mt-6 flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="size-4 animate-spin" />
              Loading share details…
            </div>
          ) : (
            <dl className="mt-6 divide-y divide-hairline">
              <div className="py-3">
                <dt className="text-xs text-ink-muted">Shared with</dt>
                <dd className="mt-2 space-y-2">
                  {recipients.length === 0 ? (
                    <p className="text-sm text-ink-muted">No recipients</p>
                  ) : (
                    recipients.map((recipient) => {
                      const label = recipientLabel(recipient);
                      const recipientStatus = (recipient.status || "").toLowerCase();
                      return (
                        <div
                          key={recipient.id || recipient.email}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                              {initials(label)}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-ink">
                                {label}
                              </span>
                              <span className="block truncate text-xs text-ink-muted">
                                {recipient.email}
                                {recipientStatus && recipientStatus !== "active"
                                  ? ` · ${recipientStatus}`
                                  : ""}
                              </span>
                            </span>
                          </div>
                          {recipientStatus !== "revoked" && !revoked ? (
                            <button
                              type="button"
                              onClick={() => setConfirm({ kind: "recipient", recipient })}
                              className="text-xs text-destructive hover:underline"
                            >
                              Revoke
                            </button>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </dd>
              </div>
              <DetailRow icon={Eye} label="Access" value={accessLabel(detail.permissionLabel)} />
              <DetailRow
                icon={Calendar}
                label="Shared on"
                value={formatShareDate(detail.createdAt, true)}
              />
              <DetailRow
                icon={Calendar}
                label="Expires on"
                value={formatExpiry(detail.expiresAt)}
              />
              <div className="flex items-center justify-between py-3">
                <dt className="flex items-center gap-2 text-sm text-ink-muted">
                  <CheckCircle2 className="size-4" />
                  Status
                </dt>
                <dd>
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-xs font-medium",
                      statusLabel === "Active" && "bg-success/15 text-success",
                      statusLabel === "Expired" && "bg-warning/15 text-warning",
                      statusLabel === "Revoked" && "bg-muted text-ink-muted",
                    )}
                  >
                    {statusLabel}
                  </span>
                </dd>
              </div>
            </dl>
          )}
        </div>
      )}

      <Dialog open={Boolean(confirm)} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {confirm?.kind === "all" ? "Revoke all access?" : "Revoke this recipient?"}
            </DialogTitle>
            <DialogDescription>
              {confirm?.kind === "all"
                ? "Everyone will lose access to this shared item. The item stays in your vault."
                : ` ${confirm?.kind === "recipient" ? recipientLabel(confirm.recipient) : "This person"} will lose access immediately.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="h-10 rounded-lg hairline px-4 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={revokeAll.isPending || revokeRecipient.isPending}
              onClick={() => {
                if (confirm?.kind === "all") revokeAll.mutate();
                if (confirm?.kind === "recipient") revokeRecipient.mutate(confirm.recipient);
              }}
              className="h-10 rounded-lg bg-destructive px-4 text-sm font-medium text-destructive-foreground"
            >
              Revoke
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Eye;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between py-3">
      <dt className="flex items-center gap-2 text-sm text-ink-muted">
        <Icon className="size-4" />
        {label}
      </dt>
      <dd className="text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}
