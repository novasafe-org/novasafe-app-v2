import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Star,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  Loader2,
  Files,
  Sparkles,
  ChevronRight,
  Pencil,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  Share2,
  Folder,
  SlidersHorizontal,
} from "lucide-react";
import { WorkspaceLayout } from "@/components/workspace/WorkspaceLayout";
import { useWorkspaceSidebarCollapsed } from "@/components/workspace/workspace-sidebar-context";
import { sidebarStripRowClass } from "@/lib/sidebar-layout";
import { useUI } from "@/lib/ui-store";
import { useVault } from "@/lib/vault-store";
import { TYPE_META } from "@/lib/item-meta";
import { generatePassword, maskValue, isMaskPlaceholder } from "@/lib/password";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { VaultItem } from "@/lib/vault-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyFolderLabels,
  createVaultFolderAction,
  listVaultFoldersAction,
  listVaultItemsAction,
  patchVaultItemAction,
  deleteVaultItemAction,
  getVaultItemAction,
  deletePasswordVersionAction,
  deleteCustomFieldAction,
  syncCustomFieldsAction,
  listVaultAttachmentsAction,
  toActionMessage,
} from "@/lib/vault/server-actions";
import { vaultAttachmentsQueryKey, vaultItemDetailQueryKey } from "@/lib/vault/query-keys";
import {
  CustomFieldsEditor,
  CustomFieldsSection,
  PasswordHistorySection,
} from "@/components/vault/item-sections";
import type { CustomField } from "@/lib/vault-types";
import { ItemFavicon } from "@/components/vault/ItemFavicon";
import { formatRelativeAgo, formatVaultDate, groupVaultItemsByMonth } from "@/lib/vault-dates";
import { useEntitlements } from "@/lib/billing/use-entitlements";
import { Link, useBlocker } from "@tanstack/react-router";
import { useFirstVisitSkeleton } from "@/hooks/use-first-visit-skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { NameDialog } from "@/components/ui/name-dialog";
import { VaultTotpRow } from "@/components/vault/VaultTotpRow";
import { VaultAttachments } from "@/components/vault/VaultAttachments";
import { VaultDashedAddButton } from "@/components/vault/VaultDashedAddButton";
import { vaultCategoryFieldsFor, categoryShowsUrl } from "@/lib/vault/category-fields";
import { FIELD_VALUE_INDENT, FieldLabel } from "@/lib/vault/field-label-icons";
import { isLikelyTotpSecret, normalizeTotpSecret } from "@/lib/vault/totp";
import {
  setVaultEditGuard,
  subscribeVaultEditGuard,
  vaultEditBlocksNavigation,
} from "@/lib/vault/edit-guard";

const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;
const VAULT_FOLDERS_QUERY_KEY = ["vault", "folders"] as const;
const FOLDER_PREVIEW_LIMIT = 4;
const RECENTS_LIMIT = 6;
const ITEM_DETAIL_MAX = "max-w-[min(100%,46rem)]";

function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `${d}d`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}

const copy = (v: string | undefined, label: string) => {
  if (!v) return;
  navigator.clipboard.writeText(v).then(() => toast.success(`${label} copied`));
};

function mergeListedVaultItem(listed: VaultItem, previous?: VaultItem): VaultItem {
  if (!previous) return listed;
  return {
    ...listed,
    history: listed.historyReady ? listed.history : previous.history,
    historyReady: Boolean(listed.historyReady || previous.historyReady),
    password: listed.password || previous.password,
    otpSecret: listed.otpSecret ?? previous.otpSecret,
    customFields: listed.customFields.length > 0 ? listed.customFields : previous.customFields,
    attachmentCount: listed.attachmentCount ?? previous.attachmentCount,
    fieldCount: listed.fieldCount ?? previous.fieldCount,
    vault: previous.vault || listed.vault,
  };
}

export type VaultPageProps = {
  filter?: (it: VaultItem) => boolean;
};

export function VaultPage({ filter }: VaultPageProps) {
  const items = useVault((s) => s.items);
  const selectedId = useVault((s) => s.selectedId);
  const setSelected = useVault((s) => s.setSelected);
  const replaceItems = useVault((s) => s.replaceItems);
  const upsertItem = useVault((s) => s.upsertItem);
  const deleteLocalItem = useVault((s) => s.deleteItem);
  const hydratedRef = useRef(false);
  const queryClient = useQueryClient();
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [selectGuardOpen, setSelectGuardOpen] = useState(false);
  const pendingSelectRef = useRef<string | null>(null);

  const foldersQuery = useQuery({
    queryKey: VAULT_FOLDERS_QUERY_KEY,
    queryFn: () => listVaultFoldersAction(),
    staleTime: 60_000,
  });

  const itemsQuery = useQuery({
    queryKey: VAULT_ITEMS_QUERY_KEY,
    queryFn: () => listVaultItemsAction({ data: {} }),
    staleTime: 60_000,
  });

  const createFolderMutation = useMutation({
    mutationFn: (name: string) => createVaultFolderAction({ data: { name } }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: VAULT_FOLDERS_QUERY_KEY });
      setActiveFolderId(result.folder.id);
    },
  });

  const patchMutation = useMutation({
    mutationFn: (data: { id: string; patch: Record<string, unknown> }) =>
      patchVaultItemAction({ data: { id: data.id, ...data.patch } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: VAULT_FOLDERS_QUERY_KEY });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteVaultItemAction({ data: { id } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: VAULT_FOLDERS_QUERY_KEY });
    },
  });

  useEffect(() => {
    if (!itemsQuery.data?.items) return;
    if (!hydratedRef.current) hydratedRef.current = true;
    const folders = foldersQuery.data?.folders ?? [];
    const fromApi = applyFolderLabels(itemsQuery.data.items, folders);
    const previous = new Map(useVault.getState().items.map((entry) => [entry.id, entry]));
    replaceItems(fromApi.map((item) => mergeListedVaultItem(item, previous.get(item.id))));
  }, [itemsQuery.data, foldersQuery.data, replaceItems]);

  useEffect(() => {
    const listed = itemsQuery.data?.items ?? [];
    if (listed.length === 0) return;
    let cancelled = false;
    const queue = listed.map((item) => item.id);
    const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (!cancelled && queue.length > 0) {
        const itemId = queue.shift();
        if (!itemId) return;
        try {
          await Promise.all([
            queryClient.prefetchQuery({
              queryKey: vaultItemDetailQueryKey(itemId),
              queryFn: () => getVaultItemAction({ data: { id: itemId, revealSensitive: true } }),
              staleTime: 60_000,
            }),
            queryClient.prefetchQuery({
              queryKey: vaultAttachmentsQueryKey(itemId),
              queryFn: () => listVaultAttachmentsAction({ data: { itemId } }),
              staleTime: 60_000,
            }),
          ]);
          const detail = queryClient.getQueryData<{ item: VaultItem }>(
            vaultItemDetailQueryKey(itemId),
          );
          if (!cancelled && detail?.item) {
            const current = useVault.getState().items.find((entry) => entry.id === itemId);
            upsertItem({
              ...detail.item,
              lastOpenedAt: current?.lastOpenedAt ?? detail.item.lastOpenedAt,
              vault: current?.vault ?? detail.item.vault,
            });
          }
        } catch {
          // Keep list data if a single item prefetch fails.
        }
      }
    });
    void Promise.all(workers);
    return () => {
      cancelled = true;
    };
  }, [itemsQuery.data, queryClient, upsertItem]);

  useEffect(() => {
    if (!itemsQuery.error) return;
    toast.error("Could not load vault items from server.");
  }, [itemsQuery.error]);

  useEffect(() => {
    if (!foldersQuery.error) return;
    toast.error("Could not load vault folders from server.");
  }, [foldersQuery.error]);

  const scopedItems = useMemo(() => {
    return items.filter((i) => (filter ? filter(i) : !i.archived));
  }, [items, filter]);

  const list = useMemo(() => {
    return activeFolderId == null
      ? scopedItems
      : scopedItems.filter((i) => i.folderId === activeFolderId);
  }, [scopedItems, activeFolderId]);

  const folderRows = useMemo(() => {
    return (foldersQuery.data?.folders ?? []).map((folder) => ({
      id: folder.id,
      name: folder.name,
      count: folder.itemCount,
    }));
  }, [foldersQuery.data]);

  const selected = useMemo(() => {
    if (!selectedId) return null;
    return scopedItems.find((i) => i.id === selectedId) ?? null;
  }, [selectedId, scopedItems]);
  const loadingInitialData =
    (!itemsQuery.data && itemsQuery.isFetching) || (!foldersQuery.data && foldersQuery.isFetching);
  const firstVisitSkeleton = useFirstVisitSkeleton(
    "vault",
    Boolean(itemsQuery.data) && Boolean(foldersQuery.data),
  );
  const [, setGuardTick] = useState(0);
  useEffect(() => subscribeVaultEditGuard(() => setGuardTick((n) => n + 1)), []);
  const historyBlocker = useBlocker({
    shouldBlockFn: () => vaultEditBlocksNavigation(),
    enableBeforeUnload: false,
    withResolver: true,
  });

  useEffect(() => {
    return () => setVaultEditGuard({ dirty: false, saving: false });
  }, []);

  if ((loadingInitialData || firstVisitSkeleton) && !itemsQuery.isError && !foldersQuery.isError) {
    return <VaultLoadingSkeleton />;
  }

  if ((itemsQuery.isError && !itemsQuery.data) || (foldersQuery.isError && !foldersQuery.data)) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm space-y-3">
          <p className="text-sm font-semibold text-ink">Could not load vault</p>
          <p className="text-xs text-ink-muted">
            {toActionMessage(itemsQuery.error ?? foldersQuery.error)}
          </p>
          <button
            type="button"
            className="inline-flex h-9 items-center rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground"
            onClick={() => {
              void itemsQuery.refetch();
              void foldersQuery.refetch();
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceLayout
      sidebar={
        <VaultSidebarList
          items={list}
          allItemCount={scopedItems.length}
          folders={folderRows}
          activeFolderId={activeFolderId}
          onSelectFolder={setActiveFolderId}
          onCreateVault={() => setCreateFolderOpen(true)}
          selectedId={selectedId}
          onSelect={(id) => {
            if (id !== selectedId && vaultEditBlocksNavigation()) {
              pendingSelectRef.current = id;
              setSelectGuardOpen(true);
              return;
            }
            setSelected(id);
          }}
          onToggleFavorite={async (item) => {
            const next = !item.favorite;
            upsertItem({ ...item, favorite: next });
            try {
              const result = await patchMutation.mutateAsync({
                id: item.id,
                patch: { favorite: next },
              });
              upsertItem(result.item);
            } catch (err) {
              upsertItem(item);
              toast.error(toActionMessage(err));
            }
          }}
        />
      }
      sidebarExpandLabel="Show vault sidebar"
      sidebarCollapseLabel="Hide vault sidebar"
    >
      {selected ? (
        <Inspector
          item={selected}
          onUpsert={(item) =>
            upsertItem(applyFolderLabels([item], foldersQuery.data?.folders ?? [])[0] ?? item)
          }
          onDelete={deleteLocalItem}
          onPatch={async (id, patch) => {
            return patchMutation.mutateAsync({ id, patch });
          }}
          folders={foldersQuery.data?.folders ?? []}
          onDeleteRemote={async (id) => deleteMutation.mutateAsync(id)}
        />
      ) : (
        <EmptyInspector />
      )}
      <NameDialog
        open={createFolderOpen}
        title="New vault"
        description="Give this vault a name."
        confirmLabel="Create"
        busy={createFolderMutation.isPending}
        onOpenChange={setCreateFolderOpen}
        onConfirm={async (name) => {
          try {
            await createFolderMutation.mutateAsync(name);
            toast.success("Vault folder created");
            setCreateFolderOpen(false);
          } catch (err) {
            toast.error(toActionMessage(err));
          }
        }}
      />
      <ConfirmDialog
        open={selectGuardOpen}
        title="Unsaved changes"
        description="You have unsaved edits on this vault item. Keep editing, or discard the changes."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        destructive
        onOpenChange={setSelectGuardOpen}
        onConfirm={() => {
          setVaultEditGuard({ dirty: false });
          const next = pendingSelectRef.current;
          pendingSelectRef.current = null;
          setSelectGuardOpen(false);
          if (next) setSelected(next);
        }}
      />
      <ConfirmDialog
        open={historyBlocker.status === "blocked"}
        title="Unsaved changes"
        description="You have unsaved edits on this vault item. Keep editing, or discard the changes and leave."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        destructive
        onOpenChange={(next) => {
          if (!next && historyBlocker.status === "blocked") historyBlocker.reset();
        }}
        onConfirm={() => {
          setVaultEditGuard({ dirty: false });
          if (historyBlocker.status === "blocked") historyBlocker.proceed();
        }}
      />
    </WorkspaceLayout>
  );
}

function VaultLoadingSkeleton() {
  return (
    <WorkspaceLayout
      sidebar={
        <div className="animate-pulse px-2 pb-3 pt-3 space-y-2">
          <div className="h-10 rounded-xl bg-muted/70" />
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-hairline p-3 bg-surface/70">
              <div className="flex items-center gap-3">
                <div className="size-7 rounded-full bg-muted/70 shrink-0" />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-muted/70" />
                  <div className="h-3 w-1/2 rounded bg-muted/60" />
                </div>
              </div>
            </div>
          ))}
        </div>
      }
    >
      <div className="animate-pulse flex-1 min-w-0 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className={`mx-auto w-full ${ITEM_DETAIL_MAX} px-4 py-8 sm:px-6 md:px-8`}>
            <div className="space-y-4">
              <div className="flex items-start gap-4">
                <div className="size-11 rounded-full bg-muted/70 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="h-6 w-48 rounded bg-muted/70" />
                  <div className="h-3.5 w-40 rounded bg-muted/60 mt-3" />
                </div>
              </div>
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i}>
                  <div className="h-3 w-24 rounded bg-muted/60 mb-2" />
                  <div className="h-10 rounded-xl bg-muted/70" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </WorkspaceLayout>
  );
}

function VaultSidebarList({
  items,
  allItemCount,
  folders,
  activeFolderId,
  onSelectFolder,
  onCreateVault,
  selectedId,
  onSelect,
  onToggleFavorite,
}: {
  items: VaultItem[];
  allItemCount: number;
  folders: Array<{ id: string; name: string; count: number }>;
  activeFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  onCreateVault: () => void | Promise<void>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleFavorite: (item: VaultItem) => void;
}) {
  const recents = useMemo(() => {
    return [...items]
      .filter((item) => item.lastOpenedAt > 0)
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
      .slice(0, RECENTS_LIMIT);
  }, [items]);
  const monthGroups = groupVaultItemsByMonth(items);
  const [foldersExpanded, setFoldersExpanded] = useState(false);
  const previewFolders = folders.slice(0, FOLDER_PREVIEW_LIMIT);
  const overflowFolders = folders.slice(FOLDER_PREVIEW_LIMIT);
  const hasOverflow = overflowFolders.length > 0;
  const sidebarCollapsed = useWorkspaceSidebarCollapsed();

  return (
    <div className={cn("pb-3 pt-3", sidebarCollapsed ? "px-0" : "px-2")}>
      <button
        type="button"
        onClick={() => onSelectFolder(null)}
        title="All Items"
        className={cn(
          "mb-3",
          sidebarStripRowClass({
            collapsed: sidebarCollapsed,
            active: activeFolderId == null,
            tone: "vault",
          }),
          !sidebarCollapsed && "gap-2.5 py-2.5",
        )}
      >
        <Files className="size-4 shrink-0 flex-none text-ink-muted" strokeWidth={1.75} />
        {!sidebarCollapsed ? (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">All Items</span>
            <span className="text-xs tabular-nums text-ink-faint">{allItemCount}</span>
          </>
        ) : null}
      </button>

      {!sidebarCollapsed ? (
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
              Vaults
            </div>
            <button
              type="button"
              onClick={onCreateVault}
              className="grid size-6 place-items-center rounded-md text-brand transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
              aria-label="Create vault"
            >
              <Plus className="size-3.5" strokeWidth={2} />
            </button>
          </div>

          <ul className="space-y-0.5">
            {previewFolders.map((folder) => (
              <li key={folder.id}>
                <FolderRow
                  name={folder.name}
                  count={folder.count}
                  active={activeFolderId === folder.id}
                  onSelect={() => onSelectFolder(folder.id)}
                />
              </li>
            ))}
          </ul>

          {hasOverflow ? (
            <>
              <div
                className={cn(
                  "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                  foldersExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                )}
              >
                <ul className="min-h-0 overflow-hidden space-y-0.5">
                  {overflowFolders.map((folder) => (
                    <li key={folder.id}>
                      <FolderRow
                        name={folder.name}
                        count={folder.count}
                        active={activeFolderId === folder.id}
                        onSelect={() => onSelectFolder(folder.id)}
                      />
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setFoldersExpanded((v) => !v)}
                className="mt-1 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 rounded-md"
                aria-expanded={foldersExpanded}
              >
                {foldersExpanded ? "Show less" : "Show more"}
                {foldersExpanded ? (
                  <ChevronUp className="size-3.5" strokeWidth={2} aria-hidden />
                ) : (
                  <ChevronDown className="size-3.5" strokeWidth={2} aria-hidden />
                )}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {!sidebarCollapsed && recents.length > 0 ? (
        <div className="mb-4">
          <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
            Recents
          </div>
          <ul className="space-y-1">
            {recents.map((it) => (
              <li key={`recent-${it.id}`}>
                <VaultSidebarItemButton
                  item={it}
                  selectedId={selectedId}
                  sidebarCollapsed={sidebarCollapsed}
                  onSelect={onSelect}
                  onToggleFavorite={onToggleFavorite}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!sidebarCollapsed ? (
        <div className="mb-1.5 flex items-center justify-between px-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
            Vault Items
          </div>
          <span className="text-ink-faint" aria-hidden>
            <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />
          </span>
        </div>
      ) : null}

      {items.length === 0 && (
        <div className="text-center py-12 text-sm text-ink-muted">No items</div>
      )}
      <ul className={cn(sidebarCollapsed ? "space-y-1" : "space-y-3")}>
        {monthGroups.map((group) => (
          <li key={group.key}>
            {!sidebarCollapsed ? (
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                {group.label}
              </div>
            ) : null}
            <ul className="space-y-1">
              {group.items.map((it) => (
                <li key={it.id}>
                  <VaultSidebarItemButton
                    item={it}
                    selectedId={selectedId}
                    sidebarCollapsed={sidebarCollapsed}
                    onSelect={onSelect}
                    onToggleFavorite={onToggleFavorite}
                  />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VaultSidebarItemButton({
  item,
  selectedId,
  sidebarCollapsed,
  onSelect,
  onToggleFavorite,
}: {
  item: VaultItem;
  selectedId: string | null;
  sidebarCollapsed: boolean;
  onSelect: (id: string) => void;
  onToggleFavorite: (item: VaultItem) => void;
}) {
  const active = item.id === selectedId;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      title={item.title}
      aria-label={sidebarCollapsed ? item.title : undefined}
      className={sidebarStripRowClass({
        collapsed: sidebarCollapsed,
        active,
        tone: "vault",
      })}
    >
      {active && !sidebarCollapsed ? (
        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-brand" />
      ) : null}
      <span className="relative z-[1] flex size-7 shrink-0 items-center justify-center">
        <ItemFavicon item={item} size={28} />
      </span>
      {!sidebarCollapsed ? (
        <>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium">{item.title}</span>
              {item.breached ? (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-destructive"
                  title="Breach detected"
                />
              ) : null}
            </span>
            <span className="block truncate text-xs text-ink-muted">
              {item.username || item.domain || item.vault}
            </span>
          </span>
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(item);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onToggleFavorite(item);
              }
            }}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint hover:text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
            aria-label={item.favorite ? "Remove favourite" : "Favourite"}
          >
            <Star className={cn("size-3.5", item.favorite ? "fill-warning text-warning" : "")} />
          </span>
        </>
      ) : null}
    </button>
  );
}

function FolderRow({
  name,
  count,
  active,
  onSelect,
}: {
  name: string;
  count: number;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
        active ? "bg-accent text-ink" : "text-ink hover:bg-muted/70",
      )}
    >
      <Folder className="size-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
      <span className="text-xs tabular-nums text-ink-faint">{count}</span>
    </button>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  destructive,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "grid size-8 place-items-center rounded-md transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25",
        "disabled:cursor-wait disabled:opacity-60",
        destructive
          ? "text-destructive hover:text-destructive/80 hover:bg-destructive/10"
          : "text-ink-muted hover:text-ink hover:bg-muted/70",
      )}
    >
      {children}
    </button>
  );
}

function EmptyInspector() {
  return (
    <div className="h-full grid place-items-center text-center p-10 text-ink-muted">
      <div>
        <div className="size-16 mx-auto rounded-2xl brand-gradient-soft grid place-items-center mb-4">
          <Files className="size-7 text-brand" />
        </div>
        <div className="text-sm font-medium text-ink">Select an item</div>
        <div className="text-xs mt-1">Pick anything from the list to view its details</div>
      </div>
    </div>
  );
}

type EditDraft = {
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  otpSecret: string;
  appPackage: string;
  folderId: string;
};

function snapshotFromItem(item: VaultItem): EditDraft {
  return {
    title: item.title,
    username: item.username ?? "",
    password: item.password ?? "",
    url: item.url ?? "",
    notes: item.notes ?? "",
    otpSecret: item.otpSecret ?? "",
    appPackage: item.appPackage ?? "",
    folderId: item.folderId ?? "",
  };
}

function draftsEqual(a: EditDraft, b: EditDraft): boolean {
  return (
    a.title === b.title &&
    a.username === b.username &&
    a.password === b.password &&
    a.url === b.url &&
    a.notes === b.notes &&
    a.otpSecret === b.otpSecret &&
    a.appPackage === b.appPackage &&
    a.folderId === b.folderId
  );
}

function Inspector({
  item,
  onUpsert,
  onDelete,
  onPatch,
  onDeleteRemote,
  folders,
}: {
  item: VaultItem;
  onUpsert: (item: VaultItem) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Record<string, unknown>) => Promise<{ item: VaultItem }>;
  onDeleteRemote: (id: string) => Promise<{ status: "ok" }>;
  folders: Array<{ id: string; name: string }>;
}) {
  const { canUsePasswordHistory } = useEntitlements();
  const openShare = useUI((s) => s.openShare);
  const [editing, setEditing] = useState(false);
  const [revealPassword, setRevealPassword] = useState(false);
  const [customFieldsDraft, setCustomFieldsDraft] = useState<CustomField[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [show2faEditor, setShow2faEditor] = useState(false);
  const editSnapshotRef = useRef<EditDraft | null>(null);
  const committingRef = useRef(false);
  const displayLastOpenedRef = useRef(item.lastOpenedAt);
  const [displayLastOpenedAt, setDisplayLastOpenedAt] = useState(item.lastOpenedAt);
  const onUpsertRef = useRef(onUpsert);
  onUpsertRef.current = onUpsert;
  const M = TYPE_META[item.type];

  useEffect(() => {
    setEditing(false);
    setSaving(false);
    setRevealPassword(false);
    setCustomFieldsDraft([]);
    setEditDraft(null);
    setShow2faEditor(false);
    editSnapshotRef.current = null;
    setDeleteOpen(false);
    displayLastOpenedRef.current = item.lastOpenedAt;
    setDisplayLastOpenedAt(item.lastOpenedAt);
    setVaultEditGuard({ dirty: false, saving: false });
  }, [item.id]);

  const detailQuery = useQuery({
    queryKey: vaultItemDetailQueryKey(item.id),
    queryFn: () => getVaultItemAction({ data: { id: item.id, revealSensitive: true } }),
    staleTime: 60_000,
  });
  const attachmentsQuery = useQuery({
    queryKey: vaultAttachmentsQueryKey(item.id),
    queryFn: () => listVaultAttachmentsAction({ data: { itemId: item.id } }),
    staleTime: 60_000,
  });

  useEffect(() => {
    setLoadingDetails(!item.historyReady && detailQuery.isFetching);
  }, [item.historyReady, detailQuery.isFetching]);

  useEffect(() => {
    if (!detailQuery.data?.item) return;
    const pinnedLastOpened = displayLastOpenedRef.current;
    onUpsertRef.current({ ...detailQuery.data.item, lastOpenedAt: pinnedLastOpened });
  }, [detailQuery.data, item.id]);

  useEffect(() => {
    if (!detailQuery.error) return;
    console.error("[Inspector] failed loading item details", detailQuery.error);
  }, [detailQuery.error]);

  useEffect(() => {
    if (editing) {
      setCustomFieldsDraft(item.customFields.map((field) => ({ ...field })));
    }
  }, [editing, item.customFields]);

  function beginEdit() {
    const snapshot = snapshotFromItem(item);
    editSnapshotRef.current = snapshot;
    setEditDraft(snapshot);
    setShow2faEditor(Boolean(snapshot.otpSecret.trim()));
    setEditing(true);
  }

  function updateDraft<K extends keyof EditDraft>(key: K, value: EditDraft[K]) {
    setEditDraft((draft) => (draft ? { ...draft, [key]: value } : draft));
  }

  function buildPatchFromDraft(
    draft: EditDraft,
    snapshot: EditDraft,
  ): Record<string, unknown> | null {
    const patch: Record<string, unknown> = {};
    if (draft.title !== snapshot.title) patch.title = draft.title;
    if (draft.username !== snapshot.username) patch.username = draft.username;
    if (draft.url !== snapshot.url) patch.url = draft.url;
    if (draft.notes !== snapshot.notes) patch.notes = draft.notes;
    if (draft.otpSecret !== snapshot.otpSecret) {
      patch.mfaSecret = draft.otpSecret.trim() ? normalizeTotpSecret(draft.otpSecret) : null;
    }
    if (draft.appPackage !== snapshot.appPackage)
      patch.appPackage = draft.appPackage.trim() || null;
    if (draft.folderId !== snapshot.folderId) patch.folderId = draft.folderId || null;
    if (draft.password !== snapshot.password && !isMaskPlaceholder(draft.password)) {
      patch.password = draft.password;
    }
    return Object.keys(patch).length > 0 ? patch : null;
  }

  async function applyPatch(patch: Record<string, unknown>) {
    const result = await onPatch(item.id, patch);
    onUpsert(result.item);
    if (editSnapshotRef.current) {
      const next = { ...editSnapshotRef.current };
      if (patch.title !== undefined) next.title = String(patch.title);
      if (patch.username !== undefined) next.username = String(patch.username);
      if (patch.url !== undefined) next.url = String(patch.url);
      if (patch.notes !== undefined) next.notes = String(patch.notes);
      if (patch.mfaSecret !== undefined) next.otpSecret = result.item.otpSecret ?? "";
      if (patch.appPackage !== undefined) next.appPackage = result.item.appPackage ?? "";
      if (patch.folderId !== undefined) next.folderId = result.item.folderId ?? "";
      if (patch.password !== undefined) {
        next.password = result.item.password ?? String(patch.password);
      }
      editSnapshotRef.current = next;
      setEditDraft(next);
    }
    return result;
  }

  async function commitFieldOnBlur(_field: keyof EditDraft, _value: string) {
    // Fields stay local until the tick/save action, matching mobile-v2.
  }

  async function flushPendingDraft() {
    const snapshot = editSnapshotRef.current;
    const draft = editDraft;
    if (!snapshot || !draft) return;
    const patch = buildPatchFromDraft(draft, snapshot);
    if (!patch) return;
    await applyPatch(patch);
  }

  async function commitPatch(patch: Record<string, unknown>) {
    if (committingRef.current) return;
    committingRef.current = true;
    try {
      await applyPatch(patch);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      committingRef.current = false;
    }
  }

  async function toggleEditing() {
    if (saving || committingRef.current) return;
    if (editing) {
      if (editDraft?.otpSecret.trim() && !isLikelyTotpSecret(editDraft.otpSecret)) {
        toast.error("Enter a valid 2FA secret");
        return;
      }
      setSaving(true);
      setVaultEditGuard({ saving: true });
      try {
        await flushPendingDraft();
        const result = await syncCustomFieldsAction({
          data: {
            itemId: item.id,
            previous: item.customFields,
            next: customFieldsDraft,
          },
        });
        onUpsert(result.item);
        setEditing(false);
        setEditDraft(null);
        setShow2faEditor(false);
        editSnapshotRef.current = null;
        setVaultEditGuard({ dirty: false, saving: false });
        toast.success("Item updated");
      } catch (err) {
        toast.error(toActionMessage(err));
      } finally {
        setSaving(false);
        setVaultEditGuard({ saving: false });
      }
      return;
    }
    beginEdit();
  }

  useEffect(() => {
    const snapshot = editSnapshotRef.current;
    const dirty =
      (editing && Boolean(editDraft && snapshot && !draftsEqual(editDraft, snapshot))) ||
      (editing && JSON.stringify(customFieldsDraft) !== JSON.stringify(item.customFields));
    setVaultEditGuard({ dirty: Boolean(dirty), saving });
  }, [editing, editDraft, customFieldsDraft, item.customFields, saving]);

  async function handleDeletePasswordVersion(versionId: string) {
    try {
      const result = await deletePasswordVersionAction({
        data: { itemId: item.id, versionId },
      });
      onUpsert(result.item);
      toast.success("Password version deleted");
    } catch (err) {
      toast.error(toActionMessage(err));
    }
  }

  async function handleDeleteCustomField(fieldId: string) {
    try {
      const result = await deleteCustomFieldAction({
        data: { itemId: item.id, fieldId },
      });
      onUpsert(result.item);
      toast.success("Custom field deleted");
    } catch (err) {
      toast.error(toActionMessage(err));
    }
  }

  const draft = editDraft;

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDeleteRemote(item.id);
      onDelete(item.id);
      toast.success("Deleted");
      setDeleteOpen(false);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden",
        saving && "pointer-events-none opacity-70",
      )}
      aria-busy={saving}
    >
      <div className="shrink-0 w-full border-b border-hairline bg-[color:var(--canvas)] px-4 py-4 sm:px-6 md:px-8">
        <div className="flex items-start gap-4">
          <ItemFavicon item={item} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                {editing ? (
                  <h1 className="text-xl font-semibold truncate">Edit item</h1>
                ) : (
                  <h1 className="text-xl font-semibold truncate">{item.title}</h1>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-muted">
                  <span>{item.vault}</span>
                  <span aria-hidden>·</span>
                  <span>Updated {timeAgo(item.updatedAt)} ago</span>
                  <span className="sr-only">{M.label}</span>
                  {item.tags.map((t) => (
                    <span key={t} className="ml-1 rounded-md bg-accent px-2 py-0.5 text-brand-ink">
                      #{t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <IconAction
                  label={item.favorite ? "Remove favourite" : "Favourite"}
                  pressed={item.favorite}
                  onClick={() => {
                    const next = !item.favorite;
                    onUpsert({ ...item, favorite: next });
                    void commitPatch({ favorite: next });
                  }}
                >
                  <Star
                    className={cn("size-[18px]", item.favorite && "fill-warning text-warning")}
                    strokeWidth={1.75}
                  />
                </IconAction>
                <IconAction label="Share" onClick={() => openShare(item.title)}>
                  <Share2 className="size-[18px]" strokeWidth={1.75} />
                </IconAction>
                <IconAction
                  label={
                    saving
                      ? "Saving…"
                      : editing
                        ? "Save changes"
                        : loadingDetails
                          ? "Loading secure fields…"
                          : "Edit"
                  }
                  pressed={editing}
                  disabled={saving}
                  onClick={() => void toggleEditing()}
                >
                  {saving ? (
                    <Loader2 className="size-[18px] animate-spin" strokeWidth={1.75} />
                  ) : editing ? (
                    <Check className="size-[18px]" strokeWidth={1.75} />
                  ) : (
                    <Pencil className="size-[18px]" strokeWidth={1.75} />
                  )}
                </IconAction>
                <IconAction label="Delete" destructive onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="size-[18px]" strokeWidth={1.75} />
                </IconAction>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto no-scrollbar">
        <div className={`mx-auto w-full ${ITEM_DETAIL_MAX} px-4 py-6 sm:px-6 md:px-8`}>
          {editing && draft ? (
            <div className="space-y-7">
              <DetailSection title="Basic Details">
                <FieldStack>
                  <Row label="Item name *">
                    <input
                      value={draft.title}
                      onChange={(e) => updateDraft("title", e.target.value)}
                      className={RECORD_FIELD_CLASS}
                    />
                  </Row>
                  {(() => {
                    const categoryFields = vaultCategoryFieldsFor(item.type);
                    const primary = categoryFields[0];
                    const secondary = categoryFields[1];
                    return (
                      <>
                        <Row label={primary?.label ?? "Username or email"}>
                          <input
                            value={draft.username}
                            onChange={(e) => updateDraft("username", e.target.value)}
                            className={RECORD_FIELD_CLASS}
                          />
                        </Row>
                        <Row label={secondary?.label ?? "Password"}>
                          <input
                            value={draft.password}
                            onChange={(e) => updateDraft("password", e.target.value)}
                            className={`${RECORD_FIELD_CLASS} mono`}
                          />
                        </Row>
                      </>
                    );
                  })()}
                  {show2faEditor ? (
                    <Row label="2FA secret">
                      <input
                        value={draft.otpSecret}
                        onChange={(e) => updateDraft("otpSecret", e.target.value)}
                        className={`${RECORD_FIELD_CLASS} mono`}
                        placeholder="Authenticator secret"
                      />
                    </Row>
                  ) : null}
                  {categoryShowsUrl(item.type) || draft.appPackage ? (
                    <Row label="Website">
                      <input
                        value={draft.url}
                        onChange={(e) => updateDraft("url", e.target.value)}
                        className={RECORD_FIELD_CLASS}
                      />
                    </Row>
                  ) : null}
                  {categoryShowsUrl(item.type) || draft.appPackage ? (
                    <Row label="Linked app">
                      <input
                        value={draft.appPackage}
                        onChange={(e) => updateDraft("appPackage", e.target.value)}
                        className={RECORD_FIELD_CLASS}
                        placeholder="Android package or iOS bundle ID"
                      />
                    </Row>
                  ) : null}
                  <Row label="Folder">
                    <div className="relative">
                      <select
                        value={draft.folderId}
                        onChange={(e) => updateDraft("folderId", e.target.value)}
                        className={`${RECORD_FIELD_CLASS} pr-6`}
                      >
                        <option value="">Choose a folder</option>
                        {folders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-0 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
                        strokeWidth={1.75}
                      />
                    </div>
                  </Row>
                  <Row label="Notes">
                    <textarea
                      value={draft.notes}
                      onChange={(e) => updateDraft("notes", e.target.value)}
                      rows={3}
                      className={`${RECORD_FIELD_CLASS} min-h-[4.5rem] resize-none`}
                      placeholder="Add details you may need later"
                    />
                  </Row>
                </FieldStack>
              </DetailSection>

              {(() => {
                const categoryFields = vaultCategoryFieldsFor(item.type);
                const secondary = categoryFields[1];
                return secondary?.showGenerator ? (
                  <button
                    type="button"
                    onClick={() => {
                      const generated = generatePassword({ length: 20 });
                      updateDraft("password", generated);
                      toast.success("New password generated");
                    }}
                    className="flex w-full items-center gap-2 py-1 text-left text-xs font-semibold text-brand"
                  >
                    <Sparkles className="size-[18px] shrink-0" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1">Generate a strong password</span>
                    <ChevronRight className="size-4 shrink-0" strokeWidth={1.75} />
                  </button>
                ) : null;
              })()}

              {item.password !== undefined && canUsePasswordHistory ? (
                <PasswordHistorySection
                  entries={item.history}
                  onDeleteEntry={handleDeletePasswordVersion}
                />
              ) : null}

              {show2faEditor ? (
                <button
                  type="button"
                  onClick={() => {
                    updateDraft("otpSecret", "");
                    setShow2faEditor(false);
                  }}
                  className="text-xs font-semibold text-destructive"
                >
                  Remove 2FA
                </button>
              ) : (
                <VaultDashedAddButton label="Add 2FA" onClick={() => setShow2faEditor(true)} />
              )}

              <CustomFieldsEditor
                fields={customFieldsDraft}
                onChange={setCustomFieldsDraft}
                appearance="record"
              />

              {categoryShowsUrl(item.type) || draft.appPackage ? (
                <p className="text-[11px] text-ink-muted">
                  Linked app tells autofill where to offer this login, on the website or in the app.
                </p>
              ) : null}

              <VaultAttachments itemId={item.id} editable />
            </div>
          ) : (
            <div className="space-y-7">
              <DetailSection title="Basic Details">
                <FieldStack>
                  {(() => {
                    const categoryFields = vaultCategoryFieldsFor(item.type);
                    const primary = categoryFields[0];
                    const secondary = categoryFields[1];
                    return (
                      <>
                        <ViewField
                          label={primary?.label ?? "Username / Email"}
                          value={item.username ?? ""}
                          secret={Boolean(primary?.obscure)}
                        />
                        <ViewField
                          label={secondary?.label ?? "Password"}
                          value={item.password ?? ""}
                          secret={secondary?.obscure !== false}
                          revealed={revealPassword}
                          onToggleReveal={() => setRevealPassword((v) => !v)}
                        />
                      </>
                    );
                  })()}
                  {item.url ? (
                    <ViewField
                      label="Website"
                      value={item.url.replace(/^https?:\/\//, "")}
                      onCopy={() => copy(item.url, "Website")}
                    />
                  ) : null}
                  {item.type === "card" && item.cardNumber ? (
                    <ViewField label="Card number" value={item.cardNumber} secret mono />
                  ) : null}
                  {item.type === "card" && (item.cardHolder || item.cardExpiry || item.cardCvv) ? (
                    <div className="grid grid-cols-3 gap-3 py-2.5">
                      {item.cardHolder ? (
                        <ViewField label="Holder" value={item.cardHolder} compact />
                      ) : null}
                      {item.cardExpiry ? (
                        <ViewField label="Expiry" value={item.cardExpiry} compact mono />
                      ) : null}
                      {item.cardCvv ? (
                        <ViewField label="CVV" value={item.cardCvv} secret compact mono />
                      ) : null}
                    </div>
                  ) : null}
                  {item.identity ? (
                    <div className="grid grid-cols-2 gap-3 py-2.5">
                      <ViewField label="Full name" value={item.identity.fullName} compact />
                      <ViewField label="Number" value={item.identity.number} compact mono />
                      <ViewField label="Country" value={item.identity.country} compact />
                      {item.identity.expiry ? (
                        <ViewField label="Expiry" value={item.identity.expiry} compact />
                      ) : null}
                    </div>
                  ) : null}
                  {item.appPackage ? (
                    <ViewField label="Linked app" value={item.appPackage} />
                  ) : null}
                  {item.otpSecret ? <VaultTotpRow secret={item.otpSecret} /> : null}
                  {item.notes?.trim() ? <ViewField label="Notes" value={item.notes} /> : null}
                </FieldStack>
              </DetailSection>

              {item.customFields.length > 0 ? (
                <DetailSection title="Custom Fields">
                  <CustomFieldsSection
                    fields={item.customFields}
                    onDeleteField={handleDeleteCustomField}
                    hideHeader
                  />
                </DetailSection>
              ) : loadingDetails && (item.fieldCount ?? 0) > 0 ? (
                <DetailSection title="Custom Fields">
                  <FieldSkeleton />
                  <FieldDivider />
                  <FieldSkeleton />
                </DetailSection>
              ) : null}

              {(() => {
                const cached = attachmentsQuery.data?.attachments;
                const knownEmpty =
                  (cached && cached.length === 0) ||
                  (!cached && item.attachmentCount === 0) ||
                  attachmentsQuery.isError;
                if (knownEmpty) return null;
                return (
                  <DetailSection title="Attachments">
                    {attachmentsQuery.isLoading && !cached ? (
                      <AttachmentsSkeleton />
                    ) : (
                      <VaultAttachments itemId={item.id} editable={false} showHeader={false} />
                    )}
                  </DetailSection>
                );
              })()}

              {item.password !== undefined && canUsePasswordHistory ? (
                item.history.some((entry) => !entry.active) ? (
                  <PasswordHistorySection
                    entries={item.history}
                    onDeleteEntry={handleDeletePasswordVersion}
                  />
                ) : !item.historyReady ? (
                  <DetailSection title="Password History">
                    <div className="h-[72px] animate-pulse rounded-[17px] bg-muted/70" />
                  </DetailSection>
                ) : null
              ) : null}

              {item.password !== undefined &&
              !canUsePasswordHistory &&
              item.history.some((entry) => !entry.active) ? (
                <div className="text-xs text-ink-muted">
                  Password history is a Pro feature.{" "}
                  <Link to="/account/billing" className="text-brand font-medium hover:underline">
                    Upgrade to Pro
                  </Link>
                </div>
              ) : !canUsePasswordHistory && item.password !== undefined && !item.historyReady ? (
                <div className="h-4 w-56 animate-pulse rounded bg-muted/60" />
              ) : null}

              <DetailSection title="Metadata">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <Meta k="Created" v={formatVaultDate(item.createdAt)} />
                  <Meta k="Modified" v={formatVaultDate(item.updatedAt)} />
                  <Meta k="Last opened" v={formatRelativeAgo(displayLastOpenedAt)} />
                  <Meta k="Vault" v={item.vault} />
                </div>
              </DetailSection>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete item?"
        description={`Delete "${item.title}" from your vault? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onOpenChange={setDeleteOpen}
        onConfirm={() => void handleDelete()}
      />

      <style>{`.record-field{width:100%;border:0;background:transparent;padding:2px 0;font-size:15px;font-weight:500;color:var(--ink);outline:none;box-shadow:none;-webkit-appearance:none;appearance:none}textarea.record-field{min-height:72px}select.record-field{background-image:none}.record-field:focus{outline:none;box-shadow:none}`}</style>
    </div>
  );
}

const RECORD_FIELD_CLASS = "record-field";

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
        {title}
      </h2>
      {children}
    </section>
  );
}

function FieldDivider() {
  return <div className="h-px w-full bg-hairline" aria-hidden />;
}

function FieldStack({ children }: { children: ReactNode }) {
  const items = flattenNodes(children);
  return (
    <div>
      {items.map((child, index) => (
        <div key={index}>
          {child}
          {index < items.length - 1 ? <FieldDivider /> : null}
        </div>
      ))}
    </div>
  );
}

function flattenNodes(children: ReactNode): ReactNode[] {
  const items: ReactNode[] = [];
  const visit = (node: ReactNode) => {
    if (node == null || node === false || node === true) return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node === "object" && "type" in node && node.type === Fragment) {
      visit((node.props as { children?: ReactNode }).children);
      return;
    }
    items.push(node);
  };
  visit(children);
  return items;
}

function FieldSkeleton() {
  return (
    <div className="space-y-1.5 py-2.5" aria-hidden>
      <div className="h-3 w-24 animate-pulse rounded bg-muted/70" />
      <div className="ml-5 h-4 w-2/3 animate-pulse rounded bg-muted/60" />
    </div>
  );
}

function AttachmentsSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      <div className="h-[52px] animate-pulse rounded-[13px] bg-muted/70" />
      <div className="h-[52px] animate-pulse rounded-[13px] bg-muted/60" />
    </div>
  );
}

function ViewField({
  label,
  value,
  secret,
  revealed,
  onToggleReveal,
  onCopy,
  mono,
  compact,
  mutedEmpty,
}: {
  label: string;
  value: string;
  secret?: boolean;
  revealed?: boolean;
  onToggleReveal?: () => void;
  onCopy?: () => void;
  mono?: boolean;
  compact?: boolean;
  mutedEmpty?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const display =
    secret && !revealed ? maskValue(value) : value || (mutedEmpty ? "Add notes…" : "—");

  const handleCopy = () => {
    if (mutedEmpty && !value.trim()) return;
    if (onCopy) onCopy();
    else copy(value, label);
  };

  return (
    <div
      className={cn("py-2.5", compact && "py-2")}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="text-[11px] font-medium text-brand">
        <FieldLabel label={label} />
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className={cn(
          "group relative mt-0.5 flex w-full items-center gap-2 py-0.5 text-left",
          mutedEmpty && !value.trim() && "text-ink-faint",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-[15px] font-medium",
            FIELD_VALUE_INDENT,
            mono && "mono",
            secret && "mono",
          )}
        >
          {display}
        </span>
        <span
          className={cn(
            "flex shrink-0 items-center justify-end gap-0.5 text-ink-muted transition-opacity",
            hover ? "opacity-100" : "opacity-0",
          )}
        >
          {secret && onToggleReveal && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onToggleReveal();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleReveal();
                }
              }}
              className="grid size-7 place-items-center rounded-lg hover:bg-muted/70"
              aria-label={revealed ? "Hide value" : "Reveal value"}
            >
              {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </span>
          )}
          <span className="grid size-7 place-items-center rounded-lg hover:bg-muted/70">
            <Copy className="size-3.5" />
          </span>
        </span>
      </button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5">
      <div className="text-[11px] font-medium text-brand">
        <FieldLabel label={label} />
      </div>
      <div className={cn("mt-0.5", FIELD_VALUE_INDENT)}>{children}</div>
    </div>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block px-0.5 text-[10px] font-bold text-ink-muted">
        <FieldLabel label={label} />
      </span>
      {children}
    </label>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-ink-faint mb-3">
        {title}
      </div>
      {children}
    </div>
  );
}
function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "warn" | "bad";
}) {
  const c =
    tone === "good" ? "text-success" : tone === "warn" ? "text-warning" : "text-destructive";
  return (
    <div className="rounded-lg bg-muted/60 py-2.5">
      <div className={cn("text-sm font-semibold", c)}>{value}</div>
      <div className="text-[11px] text-ink-muted mt-0.5">{label}</div>
    </div>
  );
}
function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-brand">{k}</span>
      <span className="font-medium">{v}</span>
    </div>
  );
}
