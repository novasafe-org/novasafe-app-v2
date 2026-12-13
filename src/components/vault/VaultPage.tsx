import { useEffect, useMemo, useRef, useState } from "react";
import {
  Star,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Archive,
  Trash2,
  RefreshCw,
  Loader2,
  Files,
  Globe,
  Pencil,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  Share2,
  Folder,
  SlidersHorizontal,
} from "lucide-react";
import {
  getVaultDemoItems,
  isVaultDemoItemId,
  VAULT_DEMO_FOLDER_NAMES,
} from "@/lib/vault/vault-demo-data";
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
  listVaultItemsAction,
  patchVaultItemAction,
  deleteVaultItemAction,
  getVaultItemAction,
  deletePasswordVersionAction,
  deleteCustomFieldAction,
  syncCustomFieldsAction,
  toActionMessage,
} from "@/lib/vault/server-actions";
import {
  CustomFieldsEditor,
  CustomFieldsSection,
  PasswordHistorySection,
} from "@/components/vault/item-sections";
import type { CustomField } from "@/lib/vault-types";
import { ItemFavicon } from "@/components/vault/ItemFavicon";
import {
  formatRelativeAgo,
  formatVaultDate,
  groupVaultItemsByMonth,
} from "@/lib/vault-dates";
import { useEntitlements } from "@/lib/billing/use-entitlements";
import { Link } from "@tanstack/react-router";

const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;
const FOLDER_PREVIEW_LIMIT = 4;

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

export type VaultPageProps = {
  filter?: (it: VaultItem) => boolean;
};

export function VaultPage({ filter }: VaultPageProps) {
  const items = useVault((s) => s.items);
  const vaults = useVault((s) => s.vaults);
  const createVault = useVault((s) => s.createVault);
  const selectedId = useVault((s) => s.selectedId);
  const setSelected = useVault((s) => s.setSelected);
  const replaceItems = useVault((s) => s.replaceItems);
  const upsertItem = useVault((s) => s.upsertItem);
  const deleteLocalItem = useVault((s) => s.deleteItem);
  const hydratedRef = useRef(false);
  const demoSeededRef = useRef(false);
  const queryClient = useQueryClient();
  const query = useUI((s) => s.query);
  const [activeVault, setActiveVault] = useState<string | null>(null);

  const itemsQuery = useQuery({
    queryKey: VAULT_ITEMS_QUERY_KEY,
    queryFn: () => listVaultItemsAction(),
    staleTime: 60_000,
  });

  const patchMutation = useMutation({
    mutationFn: (data: { id: string; patch: Record<string, unknown> }) =>
      patchVaultItemAction({ data: { id: data.id, ...data.patch } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteVaultItemAction({ data: { id } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VAULT_ITEMS_QUERY_KEY });
    },
  });

  useEffect(() => {
    if (!itemsQuery.data?.items) return;
    if (!hydratedRef.current) hydratedRef.current = true;
    const fromApi = itemsQuery.data.items;
    if (fromApi.length === 0 && !filter && import.meta.env.DEV) return;
    replaceItems(fromApi);
  }, [itemsQuery.data, replaceItems, filter]);

  useEffect(() => {
    if (filter || !import.meta.env.DEV) return;
    if (!itemsQuery.isFetched) return;
    const fromApi = itemsQuery.data?.items ?? [];
    if (fromApi.length > 0) return;
    if (demoSeededRef.current) return;
    demoSeededRef.current = true;
    for (const name of VAULT_DEMO_FOLDER_NAMES) createVault(name);
    const demoItems = getVaultDemoItems();
    replaceItems(demoItems);
    setSelected(demoItems[0]?.id ?? null);
  }, [
    filter,
    itemsQuery.isFetched,
    itemsQuery.data,
    createVault,
    replaceItems,
    setSelected,
  ]);

  useEffect(() => {
    if (!itemsQuery.error) return;
    console.error("[VaultPage] failed loading items", itemsQuery.error);
    toast.error("Could not load vault items from server.");
  }, [itemsQuery.error]);

  const scopedItems = useMemo(() => {
    return items.filter((i) => (filter ? filter(i) : !i.archived));
  }, [items, filter]);

  const list = useMemo(() => {
    const base =
      activeVault == null
        ? scopedItems
        : scopedItems.filter((i) => i.vault === activeVault);
    if (!query.trim()) return base;
    const q = query.toLowerCase();
    return base.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.username?.toLowerCase().includes(q) ||
        i.domain?.toLowerCase().includes(q) ||
        i.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [scopedItems, query, activeVault]);

  const folderRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of vaults) counts.set(name, 0);
    for (const item of scopedItems) {
      counts.set(item.vault, (counts.get(item.vault) ?? 0) + 1);
      if (!vaults.includes(item.vault) && !counts.has(item.vault)) {
        counts.set(item.vault, 1);
      }
    }
    const names = Array.from(
      new Set([...vaults, ...scopedItems.map((i) => i.vault)]),
    );
    return names.map((name) => ({
      name,
      count: counts.get(name) ?? 0,
    }));
  }, [vaults, scopedItems]);

  const selected = useMemo(() => {
    if (!selectedId) return null;
    return scopedItems.find((i) => i.id === selectedId) ?? null;
  }, [selectedId, scopedItems]);
  const loadingInitialData = !itemsQuery.data && itemsQuery.isFetching;

  if (loadingInitialData) {
    return <VaultLoadingSkeleton />;
  }

  return (
    <WorkspaceLayout
      sidebar={
        <VaultSidebarList
          items={list}
          allItemCount={scopedItems.length}
          folders={folderRows}
          activeVault={activeVault}
          onSelectVault={setActiveVault}
          onCreateVault={() => {
            const name = window.prompt("New vault name");
            const trimmed = name?.trim();
            if (!trimmed) return;
            createVault(trimmed);
            setActiveVault(trimmed);
          }}
          selectedId={selectedId}
          onSelect={(id) => setSelected(id)}
          onToggleFavorite={async (item) => {
            const next = !item.favorite;
            upsertItem({ ...item, favorite: next });
            if (isVaultDemoItemId(item.id)) return;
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
          onUpsert={upsertItem}
          onDelete={deleteLocalItem}
          onPatch={async (id, patch) => {
            if (isVaultDemoItemId(id)) {
              const current = items.find((i) => i.id === id);
              if (!current) throw new Error("Item not found");
              const next = { ...current, ...patch, updatedAt: Date.now() } as VaultItem;
              upsertItem(next);
              return { item: next };
            }
            return patchMutation.mutateAsync({ id, patch });
          }}
          onDeleteRemote={async (id) => {
            if (isVaultDemoItemId(id)) return { status: "ok" as const };
            return deleteMutation.mutateAsync(id);
          }}
        />
      ) : (
        <EmptyInspector />
      )}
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
          <div className="mx-auto w-full max-w-[min(100%,36rem)] px-4 py-8 sm:px-6 md:px-8">
            <div className="rounded-2xl border border-hairline bg-surface px-5 py-5 sm:px-6 sm:py-6 space-y-4">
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
  activeVault,
  onSelectVault,
  onCreateVault,
  selectedId,
  onSelect,
  onToggleFavorite,
}: {
  items: VaultItem[];
  allItemCount: number;
  folders: Array<{ name: string; count: number }>;
  activeVault: string | null;
  onSelectVault: (vault: string | null) => void;
  onCreateVault: () => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleFavorite: (item: VaultItem) => void;
}) {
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
          onClick={() => onSelectVault(null)}
          title="All Items"
          className={cn(
            "mb-3",
            sidebarStripRowClass({
              collapsed: sidebarCollapsed,
              active: activeVault == null,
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
              <li key={folder.name}>
                <FolderRow
                  name={folder.name}
                  count={folder.count}
                  active={activeVault === folder.name}
                  onSelect={() => onSelectVault(folder.name)}
                />
              </li>
            ))}
          </ul>

          {hasOverflow ? (
            <>
              <div
                className={cn(
                  "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                  foldersExpanded
                    ? "grid-rows-[1fr] opacity-100"
                    : "grid-rows-[0fr] opacity-0",
                )}
              >
                <ul className="min-h-0 overflow-hidden space-y-0.5">
                  {overflowFolders.map((folder) => (
                    <li key={folder.name}>
                      <FolderRow
                        name={folder.name}
                        count={folder.count}
                        active={activeVault === folder.name}
                        onSelect={() => onSelectVault(folder.name)}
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
          <div className="text-center py-12 text-sm text-ink-muted">No items match</div>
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
                {group.items.map((it) => {
                  const active = it.id === selectedId;
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(it.id)}
                        title={it.title}
                        aria-label={sidebarCollapsed ? it.title : undefined}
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
                          <ItemFavicon item={it} size={28} />
                        </span>
                        {!sidebarCollapsed ? (
                          <>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-medium">{it.title}</span>
                                {it.breached ? (
                                  <span
                                    className="size-1.5 shrink-0 rounded-full bg-destructive"
                                    title="Breach detected"
                                  />
                                ) : null}
                              </span>
                              <span className="block truncate text-xs text-ink-muted">
                                {it.username || it.domain || it.vault}
                              </span>
                            </span>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavorite(it);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onToggleFavorite(it);
                                }
                              }}
                              className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint hover:text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
                              aria-label={it.favorite ? "Remove favourite" : "Favourite"}
                            >
                              <Star
                                className={cn(
                                  "size-3.5",
                                  it.favorite ? "fill-warning text-warning" : "",
                                )}
                              />
                            </span>
                          </>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
    </div>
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
};

function snapshotFromItem(item: VaultItem): EditDraft {
  return {
    title: item.title,
    username: item.username ?? "",
    password: item.password ?? "",
    url: item.url ?? "",
    notes: item.notes ?? "",
  };
}

function Inspector({
  item,
  onUpsert,
  onDelete,
  onPatch,
  onDeleteRemote,
}: {
  item: VaultItem;
  onUpsert: (item: VaultItem) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Record<string, unknown>) => Promise<{ item: VaultItem }>;
  onDeleteRemote: (id: string) => Promise<{ status: "ok" }>;
}) {
  const { canUsePasswordHistory } = useEntitlements();
  const openShare = useUI((s) => s.openShare);
  const [editing, setEditing] = useState(false);
  const [revealPassword, setRevealPassword] = useState(false);
  const [customFieldsDraft, setCustomFieldsDraft] = useState<CustomField[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const editSnapshotRef = useRef<EditDraft | null>(null);
  const committingRef = useRef(false);
  const displayLastOpenedRef = useRef(item.lastOpenedAt);
  const [displayLastOpenedAt, setDisplayLastOpenedAt] = useState(item.lastOpenedAt);
  const M = TYPE_META[item.type];

  useEffect(() => {
    setEditing(false);
    setSaving(false);
    setRevealPassword(false);
    setCustomFieldsDraft([]);
    setEditDraft(null);
    editSnapshotRef.current = null;
    displayLastOpenedRef.current = item.lastOpenedAt;
    setDisplayLastOpenedAt(item.lastOpenedAt);
  }, [item.id]);

  useEffect(() => {
    if (isVaultDemoItemId(item.id)) {
      setLoadingDetails(false);
      return;
    }
    let cancelled = false;
    setLoadingDetails(true);
    getVaultItemAction({ data: { id: item.id, revealSensitive: true } })
      .then((result) => {
        if (!cancelled) {
          const pinnedLastOpened = displayLastOpenedRef.current;
          onUpsert({ ...result.item, lastOpenedAt: pinnedLastOpened });
        }
      })
      .catch((err) => {
        if (!cancelled) console.error("[Inspector] failed loading item details", err);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, onUpsert]);

  useEffect(() => {
    if (editing) {
      setCustomFieldsDraft(item.customFields.map((field) => ({ ...field })));
    }
  }, [editing, item.customFields]);

  function beginEdit() {
    const snapshot = snapshotFromItem(item);
    editSnapshotRef.current = snapshot;
    setEditDraft(snapshot);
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
    if (
      draft.password !== snapshot.password &&
      !isMaskPlaceholder(draft.password)
    ) {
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
      if (patch.password !== undefined) {
        next.password = result.item.password ?? String(patch.password);
      }
      editSnapshotRef.current = next;
      setEditDraft(next);
    }
    return result;
  }

  async function commitFieldOnBlur(field: keyof EditDraft, value: string) {
    if (!editing || committingRef.current) return;
    const snapshot = editSnapshotRef.current;
    if (!snapshot || value === snapshot[field]) return;
    if (field === "password" && isMaskPlaceholder(value)) return;

    const patch: Record<string, unknown> = { [field]: value };
    committingRef.current = true;
    try {
      await applyPatch(patch);
    } catch (err) {
      toast.error(toActionMessage(err));
    } finally {
      committingRef.current = false;
    }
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
      setSaving(true);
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
        editSnapshotRef.current = null;
      } catch (err) {
        toast.error(toActionMessage(err));
      } finally {
        setSaving(false);
      }
      return;
    }
    if (loadingDetails) {
      toast.message("Loading secure fields…");
      return;
    }
    beginEdit();
  }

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

  function handleDelete() {
    onDeleteRemote(item.id)
      .then(() => {
        onDelete(item.id);
        toast.success("Deleted");
      })
      .catch((err) => toast.error(toActionMessage(err)));
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 w-full border-b border-hairline bg-surface px-4 py-4 sm:px-6 md:px-8">
        <div className="flex items-start gap-4">
              <ItemFavicon item={item} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    {editing && draft ? (
                      <input
                        value={draft.title}
                        onChange={(e) => updateDraft("title", e.target.value)}
                        onBlur={(e) => void commitFieldOnBlur("title", e.target.value)}
                        className="text-xl font-semibold bg-transparent outline-none w-full field border-0 shadow-none px-0 h-auto"
                      />
                    ) : (
                      <h1 className="text-xl font-semibold truncate">{item.title}</h1>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-muted">
                      <span>{item.vault}</span>
                      <span aria-hidden>·</span>
                      <span>Updated {timeAgo(item.updatedAt)} ago</span>
                      <span className="sr-only">{M.label}</span>
                      {item.tags.map((t) => (
                        <span
                          key={t}
                          className="ml-1 rounded-md bg-accent px-2 py-0.5 text-brand-ink"
                        >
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
                        className={cn(
                          "size-[18px]",
                          item.favorite && "fill-warning text-warning",
                        )}
                        strokeWidth={1.75}
                      />
                    </IconAction>
                    <IconAction
                      label="Share"
                      onClick={() => openShare(item.title)}
                    >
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
                      disabled={saving || (loadingDetails && !editing)}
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
                    <IconAction label="Delete" destructive onClick={handleDelete}>
                      <Trash2 className="size-[18px]" strokeWidth={1.75} />
                    </IconAction>
                  </div>
                </div>
              </div>
            </div>
      </div>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto no-scrollbar">
        <div className="mx-auto w-full max-w-[min(100%,36rem)] px-4 py-6 sm:px-6 md:px-8">
          <div className="space-y-5 rounded-2xl border border-hairline bg-surface px-5 py-5 shadow-[var(--shadow-float)] sm:px-6 sm:py-6">
              {item.username !== undefined &&
                (editing && draft ? (
                  <Row label="Username / Email">
                    <input
                      value={draft.username}
                      onChange={(e) => updateDraft("username", e.target.value)}
                      onBlur={(e) => void commitFieldOnBlur("username", e.target.value)}
                      className="field"
                    />
                  </Row>
                ) : (
                  <ViewField label="Username / Email" value={item.username ?? ""} />
                ))}

              {item.password !== undefined &&
                (editing && draft ? (
                  <Row label="Password">
                    <input
                      value={draft.password}
                      onChange={(e) => updateDraft("password", e.target.value)}
                      onBlur={(e) => void commitFieldOnBlur("password", e.target.value)}
                      className="field mono"
                    />
                    <ActionBtn
                      onClick={() => {
                        const generated = generatePassword({ length: 20 });
                        updateDraft("password", generated);
                        void commitFieldOnBlur("password", generated);
                        toast.success("New password generated");
                      }}
                    >
                      <RefreshCw className="size-3.5" />
                    </ActionBtn>
                  </Row>
                ) : (
                  <ViewField
                    label="Password"
                    value={item.password ?? ""}
                    secret
                    revealed={revealPassword}
                    onToggleReveal={() => setRevealPassword((v) => !v)}
                  />
                ))}

              {item.url &&
                (editing && draft ? (
                  <Row label="Website">
                    <input
                      value={draft.url}
                      onChange={(e) => updateDraft("url", e.target.value)}
                      onBlur={(e) => void commitFieldOnBlur("url", e.target.value)}
                      className="field"
                    />
                    <ActionBtn onClick={() => window.open(draft.url || item.url, "_blank")}>
                      <ExternalLink className="size-3.5" />
                    </ActionBtn>
                  </Row>
                ) : (
                  <ViewField
                    label="Website"
                    value={item.url.replace(/^https?:\/\//, "")}
                    onCopy={() => copy(item.url, "Website")}
                  />
                ))}

              {item.type === "card" && !editing && (
                <>
                  <ViewField label="Card number" value={item.cardNumber ?? ""} secret mono />
                  <div className="grid grid-cols-3 gap-3">
                    <ViewField label="Holder" value={item.cardHolder ?? ""} compact />
                    <ViewField label="Expiry" value={item.cardExpiry ?? ""} compact mono />
                    <ViewField label="CVV" value={item.cardCvv ?? ""} secret compact mono />
                  </div>
                </>
              )}

              {item.identity && !editing && (
                <div className="grid grid-cols-2 gap-3">
                  <ViewField label="Full name" value={item.identity.fullName} compact />
                  <ViewField label="Number" value={item.identity.number} compact mono />
                  <ViewField label="Country" value={item.identity.country} compact />
                  <ViewField label="Expiry" value={item.identity.expiry ?? ""} compact />
                </div>
              )}

              {editing ? (
                <CustomFieldsEditor fields={customFieldsDraft} onChange={setCustomFieldsDraft} />
              ) : (
                <CustomFieldsSection
                  fields={item.customFields}
                  onAddField={() => void toggleEditing()}
                  onDeleteField={handleDeleteCustomField}
                />
              )}

              {editing && draft ? (
                <Field label="Notes">
                  <textarea
                    value={draft.notes}
                    onChange={(e) => updateDraft("notes", e.target.value)}
                    onBlur={(e) => void commitFieldOnBlur("notes", e.target.value)}
                    rows={3}
                    className="field resize-none py-2.5"
                    placeholder="Add notes…"
                  />
                </Field>
              ) : (
                <ViewField
                  label="Notes"
                  value={item.notes?.trim() ? item.notes : "Add notes…"}
                  mutedEmpty
                />
              )}

              {item.url && !editing && (
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  <Globe className="size-3.5 shrink-0" />
                  <span className="truncate">{item.url.replace(/^https?:\/\//, "")}</span>
                </div>
              )}

              {item.password !== undefined && canUsePasswordHistory && (
                <PasswordHistorySection
                  entries={item.history}
                  onDeleteEntry={handleDeletePasswordVersion}
                />
              )}

              {item.password !== undefined && !canUsePasswordHistory && (
                <div className="rounded-xl hairline bg-surface/60 px-3 py-3 text-xs text-ink-muted">
                  Password history is a Pro feature.{" "}
                  <Link to="/account/billing" className="text-brand font-medium hover:underline">
                    Upgrade to Pro
                  </Link>
                </div>
              )}

              {loadingDetails &&
                item.history.length === 0 &&
                item.customFields.length === 0 && (
                  <p className="text-xs text-ink-muted">Loading secure fields…</p>
                )}

              <Section title="Metadata">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <Meta k="Created" v={formatVaultDate(item.createdAt)} />
                  <Meta k="Modified" v={formatVaultDate(item.updatedAt)} />
                  <Meta k="Last opened" v={formatRelativeAgo(displayLastOpenedAt)} />
                  <Meta k="Vault" v={item.vault} />
                </div>
              </Section>
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[min(100%,36rem)] shrink-0 items-center justify-between px-4 pb-4 pt-3 sm:px-6 md:px-8">
        <div className="text-xs text-ink-faint">End-to-end encrypted</div>
        <button
          type="button"
          onClick={() => {
            onUpsert({ ...item, archived: true });
            void commitPatch({ archived: true });
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-ink-muted transition-colors hover:bg-muted/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
        >
          <Archive className="size-3.5" />
          Archive
        </button>
      </div>

      <style>{`.field{height:38px;padding:0 12px;border-radius:10px;border:1px solid var(--hairline);background:var(--surface);font-size:13.5px;width:100%;outline:none}.field:focus{box-shadow:0 0 0 3px color-mix(in oklab, var(--brand) 22%, transparent);border-color:transparent}`}</style>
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
    <div className={compact ? "" : ""}>
      <div className="text-xs font-medium text-ink-muted mb-1.5">{label}</div>
      <button
        type="button"
        onClick={handleCopy}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={cn(
          "group w-full text-left relative flex items-center gap-2 rounded-xl px-3 py-2.5 transition-colors",
          hover && "bg-muted/45",
          mutedEmpty && !value.trim() && "text-ink-faint",
        )}
      >
        <span className={cn("flex-1 min-w-0 text-sm truncate", mono && "mono", secret && "mono")}>
          {display}
        </span>
        <span
          className={cn(
            "flex items-center gap-0.5 shrink-0 text-ink-muted w-[68px] justify-end transition-opacity",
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
                className="size-8 rounded-lg hover:bg-surface/80 grid place-items-center"
                aria-label={revealed ? "Hide value" : "Reveal value"}
              >
                {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </span>
            )}
            <span className="size-8 rounded-lg hover:bg-surface/80 grid place-items-center">
              <Copy className="size-3.5" />
            </span>
        </span>
      </button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-ink-muted mb-1.5">{label}</div>
      <div className="flex items-center gap-2">{children}</div>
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
function ActionBtn({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className="size-9 rounded-lg hairline hover:bg-muted grid place-items-center shrink-0"
    >
      {children}
    </button>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl hairline bg-surface/60 p-4">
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
      <span className="text-ink-muted">{k}</span>
      <span className="font-medium">{v}</span>
    </div>
  );
}
