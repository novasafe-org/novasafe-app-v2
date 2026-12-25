import { useEffect, useState } from "react";
import { Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { VaultItemAttachment } from "@/lib/api";
import {
  deleteVaultAttachmentAction,
  listVaultAttachmentsAction,
  toActionMessage,
  uploadVaultAttachmentAction,
} from "@/lib/vault/server-actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldLabel } from "@/lib/vault/field-label-icons";

const MAX_ATTACHMENTS = 10;
const MAX_BYTES = 5 * 1024 * 1024;

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

export function VaultAttachments({ itemId, editable }: { itemId: string; editable: boolean }) {
  const [attachments, setAttachments] = useState<VaultItemAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<VaultItemAttachment | null>(null);

  const reload = async () => {
    setLoading(true);
    try {
      const result = await listVaultAttachmentsAction({ data: { itemId } });
      setAttachments(result.attachments);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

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

  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-brand">
        <FieldLabel label="Attachments" />
      </div>
      {loading ? (
        <p className="text-xs text-ink-muted">Loading attachments…</p>
      ) : attachments.length === 0 ? (
        <p className="text-xs text-ink-muted">No attachments yet.</p>
      ) : (
        <ul className="space-y-1">
          {attachments.map((file) => (
            <li
              key={file.id}
              className="group flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-muted/45"
            >
              <Paperclip className="size-3.5 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate text-sm">{file.title}</span>
              {editable ? (
                <button
                  type="button"
                  aria-label={`Delete ${file.title}`}
                  className="grid size-8 place-items-center rounded-lg text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
                  onClick={() => setPendingDelete(file)}
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {editable ? (
        <label className="mt-2 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-hairline px-3 text-xs font-medium text-brand hover:bg-muted/50">
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Paperclip className="size-3.5" />
          )}
          {uploading ? "Uploading…" : "Add attachments"}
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
        </label>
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
    <div>
      <div className="mb-1.5 text-xs font-medium text-brand">
        <FieldLabel label="Attachments" />
      </div>
      {files.length > 0 ? (
        <ul className="mb-2 space-y-1">
          {files.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 text-sm">
              <Paperclip className="size-3.5 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate">{entry.file.name}</span>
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
      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-hairline px-3 text-xs font-medium text-brand hover:bg-muted/50">
        <Paperclip className="size-3.5" />
        Add attachments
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
      </label>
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
