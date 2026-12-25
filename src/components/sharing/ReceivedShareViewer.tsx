import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, EyeOff, FileText, KeyRound, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { downloadDocumentAction } from "@/lib/documents/server-actions";
import { shareErrorMessage } from "@/lib/sharing/errors";
import { accessLabel, resourceTypeLabel } from "@/lib/sharing/format";
import type { ShareSummary } from "@/lib/sharing/types";
import { getVaultItemAction } from "@/lib/vault/server-actions";
import { maskValue } from "@/lib/password";

export function ReceivedShareViewer({
  share,
  onClose,
}: {
  share: ShareSummary;
  onClose: () => void;
}) {
  const resourceId = share.resourceId;
  const isDocument = share.resourceType === "document";
  const [reveal, setReveal] = useState(false);

  const vaultQuery = useQuery({
    queryKey: ["shares", "received-item", share.id, resourceId],
    enabled: Boolean(resourceId) && !isDocument,
    queryFn: () => getVaultItemAction({ data: { id: resourceId!, revealSensitive: true } }),
  });

  const download = async () => {
    if (!resourceId) return;
    try {
      const file = await downloadDocumentAction({ data: { id: resourceId } });
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: file.contentType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename || share.itemName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(shareErrorMessage(err, "Could not download this document."));
    }
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink/30 p-4">
      <div className="w-full max-w-lg rounded-2xl hairline bg-surface shadow-float">
        <div className="flex items-start justify-between border-b border-hairline px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-softer text-brand">
              {isDocument ? <FileText className="size-5" /> : <KeyRound className="size-5" />}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-ink">{share.itemName}</h2>
              <p className="text-xs text-ink-muted">
                Shared by {share.senderName || share.senderEmail || "Someone"} ·{" "}
                {resourceTypeLabel(share.resourceType)} · {accessLabel(share.permissionLabel)}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          {!resourceId ? (
            <p className="text-sm text-destructive">This shared item is no longer available.</p>
          ) : isDocument ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-muted">
                This document was shared with you. Download it to view the file.
              </p>
              <button
                type="button"
                onClick={() => void download()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground"
              >
                <Download className="size-4" />
                Download document
              </button>
            </div>
          ) : vaultQuery.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="size-4 animate-spin" />
              Opening shared item…
            </p>
          ) : vaultQuery.isError ? (
            <p className="text-sm text-destructive">
              {shareErrorMessage(vaultQuery.error, "Could not open this shared item.")}
            </p>
          ) : (
            <dl className="space-y-3 text-sm">
              <Field label="Username" value={vaultQuery.data?.item.username || "—"} />
              <div>
                <dt className="text-xs text-ink-muted">Password</dt>
                <dd className="mt-1 flex items-center gap-2 font-medium text-ink">
                  <span className="font-mono">
                    {reveal
                      ? vaultQuery.data?.item.password || "—"
                      : maskValue(vaultQuery.data?.item.password || "")}
                  </span>
                  <button
                    type="button"
                    aria-label={reveal ? "Hide password" : "Show password"}
                    onClick={() => setReveal((value) => !value)}
                    className="text-ink-muted"
                  >
                    {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </dd>
              </div>
              <Field label="Website" value={vaultQuery.data?.item.url || "—"} />
              <Field label="Notes" value={vaultQuery.data?.item.notes || "—"} />
              {!share.canEdit ? (
                <p className="text-xs text-ink-faint">View only. You cannot edit this item.</p>
              ) : (
                <p className="text-xs text-ink-faint">
                  You have edit access. Open the item from this share to review it; editing from
                  Sharing is view-first in this release.
                </p>
              )}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-1 break-words font-medium text-ink">{value}</dd>
    </div>
  );
}
