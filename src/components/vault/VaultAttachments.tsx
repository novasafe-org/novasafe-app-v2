import { useEffect, useState } from "react";
import { Download, Loader2, Paperclip, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { VaultItemAttachment } from "@/lib/api";
import { blobFromBase64 } from "@/lib/documents/preview-bytes";
import { formatBytes, kindFromMime } from "@/lib/documents/upload-guards";
import { vaultAttachmentsQueryKey } from "@/lib/vault/query-keys";
import {
  deleteVaultAttachmentAction,
  downloadVaultAttachmentAction,
  listVaultAttachmentsAction,
  toActionMessage,
  uploadVaultAttachmentAction,
} from "@/lib/vault/server-actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldLabel } from "@/lib/vault/field-label-icons";
import { VaultDashedAddLabel } from "@/components/vault/VaultDashedAddButton";

const MAX_ATTACHMENTS = 10;
const MAX_BYTES = 5 * 1024 * 1024;

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) saveBlob(blob, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function VaultAttachments({
  itemId,
  editable,
  showHeader = true,
}: {
  itemId: string;
  editable: boolean;
  showHeader?: boolean;
}) {
  const queryClient = useQueryClient();
  const attachmentsQuery = useQuery({
    queryKey: vaultAttachmentsQueryKey(itemId),
    queryFn: () => listVaultAttachmentsAction({ data: { itemId } }),
    staleTime: 60_000,
  });
  const attachments = attachmentsQuery.data?.attachments ?? [];
  const loading = attachmentsQuery.isLoading && !attachmentsQuery.data;

  useEffect(() => {
    if (!attachmentsQuery.error) return;
    toast.error(toActionMessage(attachmentsQuery.error));
  }, [attachmentsQuery.error]);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<VaultItemAttachment | null>(null);

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: vaultAttachmentsQueryKey(itemId) });
  };

  const fetchFile = async (file: VaultItemAttachment) => {
    const result = await downloadVaultAttachmentAction({
      data: { itemId, attachmentId: file.id },
    });
    const filename = result.filename || file.title || "attachment";
    const blob = blobFromBase64(result.base64, result.contentType || file.mimeType || "");
    return { blob, filename, contentType: result.contentType || file.mimeType || "" };
  };

  const onOpen = async (file: VaultItemAttachment) => {
    if (busyId) return;
    setBusyId(file.id);
    try {
      const { blob, filename, contentType } = await fetchFile(file);
      const kind = kindFromMime(contentType, file.title);
      if (kind === "image" || kind === "pdf") openBlob(blob, filename);
      else saveBlob(blob, filename);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const onDownload = async (file: VaultItemAttachment) => {
    if (busyId) return;
    setBusyId(file.id);
    try {
      const { blob, filename } = await fetchFile(file);
      saveBlob(blob, filename);
      toast.success(`Downloaded "${filename}"`);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const onPick = async (files: FileList | null) => {
    if (!files?.length) return;
    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
      return;
    }
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > MAX_BYTES) {
          toast.error(`${file.name} is larger than 5 MB.`);
          continue;
        }
        await uploadVaultAttachmentAction({
          data: {
            itemId,
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            base64: await fileToBase64(file),
          },
        });
      }
      await reload();
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      setUploading(false);
    }
  };

  if (!editable && !loading && attachments.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {(editable ? attachments.length > 0 || loading : true) && (
        <>
          {showHeader ? (
            <div className="px-1 text-[13px] font-bold text-ink">
              <FieldLabel label="Attachments" />
            </div>
          ) : null}
          {loading ? (
            <div className="space-y-2" aria-hidden>
              <div className="h-[52px] animate-pulse rounded-[13px] bg-muted/70" />
              <div className="h-[52px] animate-pulse rounded-[13px] bg-muted/60" />
            </div>
          ) : (
            <ul className="space-y-2">
              {attachments.map((file) => {
                const busy = busyId === file.id;
                return (
                  <li
                    key={file.id}
                    className="flex items-center gap-2 rounded-[13px] border border-hairline bg-[color:var(--canvas)] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => void onOpen(file)}
                      disabled={Boolean(busyId)}
                    >
                      <Paperclip className="size-3.5 shrink-0 text-ink-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{file.title}</span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {formatBytes(file.sizeBytes)}
                          {file.mimeType ? ` · ${file.mimeType}` : ""}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Download ${file.title}`}
                      className="grid size-8 place-items-center rounded-lg text-brand hover:bg-brand/10 disabled:opacity-50"
                      disabled={Boolean(busyId)}
                      onClick={() => void onDownload(file)}
                    >
                      {busy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Download className="size-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${file.title}`}
                      className="grid size-8 place-items-center rounded-lg text-ink-muted hover:text-destructive"
                      disabled={Boolean(busyId)}
                      onClick={() => setPendingDelete(file)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {editable ? (
        uploading ? (
          <span className="flex h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand text-xs font-bold text-brand">
            <Loader2 className="size-[18px] animate-spin" />
            Uploading…
          </span>
        ) : (
          <VaultDashedAddLabel label="Attachments" icon={Paperclip}>
            <input
              type="file"
              multiple
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                void onPick(e.target.files);
                e.target.value = "";
              }}
            />
          </VaultDashedAddLabel>
        )
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete file?"
        description={
          pendingDelete
            ? `Remove "${pendingDelete.title}" from this vault item?`
            : "Remove this file?"
        }
        confirmLabel="Delete"
        destructive
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={async () => {
          if (!pendingDelete) return;
          try {
            await deleteVaultAttachmentAction({
              data: { itemId, attachmentId: pendingDelete.id },
            });
            setPendingDelete(null);
            await reload();
          } catch (err) {
            toast.error(toActionMessage(err));
          }
        }}
      />
    </div>
  );
}

export type PendingAttachment = { id: string; file: File };

export function PendingAttachmentsPicker({
  files,
  onChange,
}: {
  files: PendingAttachment[];
  onChange: (files: PendingAttachment[]) => void;
}) {
  return (
    <div className="space-y-2.5">
      {files.length > 0 ? (
        <ul className="space-y-2">
          {files.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-2 rounded-[13px] border border-hairline bg-[color:var(--canvas)] px-3 py-2.5 text-sm"
            >
              <Paperclip className="size-3.5 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate font-medium">{entry.file.name}</span>
              <button
                type="button"
                className="text-xs text-destructive"
                onClick={() => onChange(files.filter((item) => item.id !== entry.id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <VaultDashedAddLabel label="Attachments" icon={Paperclip}>
        <input
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            const next = [...files];
            for (const file of picked) {
              if (next.length >= MAX_ATTACHMENTS) {
                toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
                break;
              }
              if (file.size > MAX_BYTES) {
                toast.error(`${file.name} is larger than 5 MB.`);
                continue;
              }
              next.push({ id: crypto.randomUUID(), file });
            }
            onChange(next);
            e.target.value = "";
          }}
        />
      </VaultDashedAddLabel>
    </div>
  );
}

export async function uploadPendingAttachments(itemId: string, files: PendingAttachment[]) {
  for (const entry of files) {
    await uploadVaultAttachmentAction({
      data: {
        itemId,
        filename: entry.file.name,
        mimeType: entry.file.type || "application/octet-stream",
        base64: await fileToBase64(entry.file),
      },
    });
  }
}
