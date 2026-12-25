import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, KeyRound, MoreHorizontal, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";

import { ReceivedShareViewer } from "@/components/sharing/ReceivedShareViewer";
import { SharedItemDetail } from "@/components/sharing/SharedItemDetail";
import { SHARES_RECEIVED_QUERY_KEY, SHARES_SENT_QUERY_KEY } from "@/lib/sharing/query-keys";
import { shareErrorMessage } from "@/lib/sharing/errors";
import {
  accessLabel,
  formatExpiry,
  initials,
  isPendingRequest,
  isShareExpired,
  isShareRevoked,
  peopleLine,
  recipientLabel,
  relativeTime,
  resourceTypeLabel,
} from "@/lib/sharing/format";
import {
  acceptShareAction,
  declineShareAction,
  listReceivedSharesAction,
  listSentSharesAction,
  revokeShareAllAction,
  touchShareAction,
} from "@/lib/sharing/server-actions";
import type { ShareSummary } from "@/lib/sharing/types";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

type TabId = "mine" | "with-me" | "requests";
type ItemFilter = "all" | "vault_item" | "document" | "card";
type AccessFilter = "all" | "view" | "edit";

export function SharingPage() {
  const queryClient = useQueryClient();
  const openShare = useUI((s) => s.openShare);
  const [tab, setTab] = useState<TabId>("mine");
  const [itemFilter, setItemFilter] = useState<ItemFilter>("all");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedShare, setSelectedShare] = useState<ShareSummary | null>(null);
  const [viewing, setViewing] = useState<ShareSummary | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  const sentQuery = useQuery({
    queryKey: SHARES_SENT_QUERY_KEY,
    queryFn: () => listSentSharesAction(),
  });
  const receivedQuery = useQuery({
    queryKey: SHARES_RECEIVED_QUERY_KEY,
    queryFn: () => listReceivedSharesAction(),
  });

  const pending = useMemo(
    () => (receivedQuery.data?.shares ?? []).filter(isPendingRequest),
    [receivedQuery.data?.shares],
  );
  const withMe = useMemo(
    () =>
      (receivedQuery.data?.shares ?? []).filter(
        (share) => (share.recipientStatus || "").toLowerCase() !== "pending",
      ),
    [receivedQuery.data?.shares],
  );

  const sentRows = useMemo(
    () => filterShares(sentQuery.data?.shares ?? [], itemFilter, accessFilter, search),
    [accessFilter, itemFilter, search, sentQuery.data?.shares],
  );
  const withMeRows = useMemo(
    () => filterShares(withMe, itemFilter, accessFilter, search),
    [accessFilter, itemFilter, search, withMe],
  );

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SHARES_SENT_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: SHARES_RECEIVED_QUERY_KEY }),
    ]);
  };

  const acceptMutation = useMutation({
    mutationFn: (shareId: string) => acceptShareAction({ data: { shareId } }),
    onSuccess: async () => {
      toast.success("Share accepted");
      await refresh();
    },
    onError: (err) => toast.error(shareErrorMessage(err, "Could not accept this share.")),
  });
  const declineMutation = useMutation({
    mutationFn: (shareId: string) => declineShareAction({ data: { shareId } }),
    onSuccess: async () => {
      toast.success("Share declined");
      await refresh();
    },
    onError: (err) => toast.error(shareErrorMessage(err, "Could not decline this share.")),
  });
  const revokeMutation = useMutation({
    mutationFn: (share: ShareSummary) =>
      revokeShareAllAction({ data: { shareId: share.id, shareIds: share.shareIds } }),
    onSuccess: async () => {
      toast.success("Share revoked");
      setMenuId(null);
      await refresh();
    },
    onError: (err) => toast.error(shareErrorMessage(err, "Could not revoke this share.")),
  });

  const openReceived = async (share: ShareSummary) => {
    if (isShareRevoked(share)) {
      toast.error("Access to this share was revoked.");
      return;
    }
    if (isShareExpired(share)) {
      toast.error("This share has expired.");
      await refresh();
      return;
    }
    if (isPendingRequest(share)) {
      setTab("requests");
      return;
    }
    try {
      await touchShareAction({ data: { shareId: share.id } });
    } catch (err) {
      toast.error(shareErrorMessage(err, "Could not open this share."));
      await refresh();
      return;
    }
    setViewing(share);
  };

  if (selectedShare) {
    return <SharedItemDetail share={selectedShare} onBack={() => setSelectedShare(null)} />;
  }

  const loading = tab === "mine" ? sentQuery.isLoading : receivedQuery.isLoading;
  const error = tab === "mine" ? sentQuery.error : receivedQuery.error;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Sharing</h1>
          <p className="text-sm text-ink-muted">
            Manage items you’ve shared and items shared with you.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openShare()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground shadow-float"
        >
          <Plus className="size-4" />
          Share Item
        </button>
      </div>

      <div className="mb-4 flex gap-5 border-b border-hairline">
        <TabButton active={tab === "mine"} onClick={() => setTab("mine")}>
          My Shares
        </TabButton>
        <TabButton active={tab === "with-me"} onClick={() => setTab("with-me")}>
          Shared With Me
        </TabButton>
        <TabButton active={tab === "requests"} onClick={() => setTab("requests")}>
          Requests
          {pending.length > 0 ? (
            <span className="ml-1.5 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
              {pending.length}
            </span>
          ) : null}
        </TabButton>
      </div>

      {tab !== "requests" ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            value={itemFilter}
            onChange={(e) => setItemFilter(e.target.value as ItemFilter)}
            className="h-9 rounded-lg hairline bg-surface px-3 text-sm"
            aria-label="Filter by item type"
          >
            <option value="all">All Items</option>
            <option value="vault_item">Vault items</option>
            <option value="document">Documents</option>
            <option value="card">Cards</option>
          </select>
          <select
            value={accessFilter}
            onChange={(e) => setAccessFilter(e.target.value as AccessFilter)}
            className="h-9 rounded-lg hairline bg-surface px-3 text-sm"
            aria-label="Filter by access"
          >
            <option value="all">All Access</option>
            <option value="view">View</option>
            <option value="edit">View & Edit</option>
          </select>
          <label className="ml-auto flex h-9 min-w-[14rem] flex-1 items-center gap-2 rounded-lg hairline bg-surface px-3 sm:max-w-xs sm:flex-none">
            <Search className="size-3.5 text-ink-faint" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shared items..."
              className="h-full w-full bg-transparent text-sm outline-none"
            />
          </label>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto rounded-2xl hairline bg-surface">
        {loading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-destructive">
            {shareErrorMessage(error, "Could not load sharing.")}
            <div className="mt-3">
              <button
                type="button"
                onClick={() => void refresh()}
                className="rounded-lg hairline px-3 py-1.5 text-sm text-ink"
              >
                Try again
              </button>
            </div>
          </div>
        ) : tab === "requests" ? (
          <RequestsList
            items={pending}
            busy={acceptMutation.isPending || declineMutation.isPending}
            onAccept={(id) => acceptMutation.mutate(id)}
            onDecline={(id) => declineMutation.mutate(id)}
            accepted={withMe.filter((share) => (share.recipientStatus || "") === "active")}
          />
        ) : tab === "mine" ? (
          <MineTable
            rows={sentRows}
            menuId={menuId}
            onMenu={setMenuId}
            onOpen={setSelectedShare}
            onRevoke={(share) => revokeMutation.mutate(share)}
          />
        ) : (
          <WithMeTable rows={withMeRows} onOpen={(share) => void openReceived(share)} />
        )}
      </div>

      {viewing ? <ReceivedShareViewer share={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

function filterShares(
  rows: ShareSummary[],
  itemFilter: ItemFilter,
  accessFilter: AccessFilter,
  search: string,
) {
  const q = search.trim().toLowerCase();
  return rows.filter((share) => {
    if (itemFilter !== "all" && share.resourceType !== itemFilter) return false;
    const access = accessLabel(share.permissionLabel).toLowerCase();
    if (accessFilter === "view" && access !== "view") return false;
    if (accessFilter === "edit" && !access.includes("edit")) return false;
    if (!q) return true;
    const haystack = [
      share.itemName,
      share.senderName,
      share.senderEmail,
      peopleLine(share),
      resourceTypeLabel(share.resourceType),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative pb-2 text-sm font-medium",
        active ? "text-brand" : "text-ink-muted hover:text-ink",
      )}
    >
      {children}
      {active ? (
        <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand" />
      ) : null}
    </button>
  );
}

function MineTable({
  rows,
  menuId,
  onMenu,
  onOpen,
  onRevoke,
}: {
  rows: ShareSummary[];
  menuId: string | null;
  onMenu: (id: string | null) => void;
  onOpen: (share: ShareSummary) => void;
  onRevoke: (share: ShareSummary) => void;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Nothing shared yet"
        body="Share a vault item or document to see it here."
      />
    );
  }
  return (
    <table className="w-full min-w-[720px] text-sm">
      <thead className="bg-muted/40 text-xs text-ink-muted">
        <tr>
          <th className="w-10 p-3" />
          <th className="p-3 text-left font-medium">Item</th>
          <th className="p-3 text-left font-medium">Shared With</th>
          <th className="p-3 text-left font-medium">Access</th>
          <th className="p-3 text-left font-medium">Expires</th>
          <th className="w-12 p-3" />
        </tr>
      </thead>
      <tbody>
        {rows.map((share) => {
          const expired = isShareExpired(share);
          const revoked = isShareRevoked(share);
          return (
            <tr
              key={`${share.id}:${share.status}`}
              className="cursor-pointer border-t border-hairline hover:bg-muted/30"
              onClick={() => onOpen(share)}
            >
              <td className="p-3" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" aria-label={`Select ${share.itemName}`} />
              </td>
              <td className="p-3">
                <div className="flex items-center gap-3">
                  <ItemMark share={share} />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{share.itemName}</div>
                    <div className="text-xs text-ink-muted">
                      {resourceTypeLabel(share.resourceType)}
                      {revoked ? " · Revoked" : expired ? " · Expired" : ""}
                    </div>
                  </div>
                </div>
              </td>
              <td className="p-3">
                <div className="flex items-center gap-2">
                  <PeopleMark share={share} />
                  <span className="truncate text-ink-muted">{peopleLine(share)}</span>
                </div>
              </td>
              <td className="p-3">
                <AccessPill label={accessLabel(share.permissionLabel)} />
              </td>
              <td className="p-3 text-ink-muted">{formatExpiry(share.expiresAt)}</td>
              <td className="relative p-3" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-label={`Actions for ${share.itemName}`}
                  onClick={() => onMenu(menuId === share.id ? null : share.id)}
                  className="grid size-8 place-items-center rounded-lg hover:bg-muted"
                >
                  <MoreHorizontal className="size-4" />
                </button>
                {menuId === share.id ? (
                  <div className="absolute right-3 z-10 mt-1 w-36 rounded-lg hairline bg-surface py-1 shadow-float">
                    <button
                      type="button"
                      className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        onMenu(null);
                        onOpen(share);
                      }}
                    >
                      View details
                    </button>
                    {!revoked ? (
                      <button
                        type="button"
                        className="block w-full px-3 py-1.5 text-left text-sm text-destructive hover:bg-muted"
                        onClick={() => onRevoke(share)}
                      >
                        Revoke
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function WithMeTable({
  rows,
  onOpen,
}: {
  rows: ShareSummary[];
  onOpen: (share: ShareSummary) => void;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Nothing shared with you"
        body="Items other people share with you will appear here."
      />
    );
  }
  return (
    <table className="w-full min-w-[680px] text-sm">
      <thead className="bg-muted/40 text-xs text-ink-muted">
        <tr>
          <th className="p-3 text-left font-medium">Item</th>
          <th className="p-3 text-left font-medium">Shared by</th>
          <th className="p-3 text-left font-medium">Access</th>
          <th className="p-3 text-left font-medium">Status</th>
          <th className="p-3 text-left font-medium">Expires</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((share) => {
          const expired = isShareExpired(share);
          const revoked = isShareRevoked(share);
          const status = revoked ? "Revoked" : expired ? "Expired" : "Active";
          return (
            <tr
              key={share.id}
              className="cursor-pointer border-t border-hairline hover:bg-muted/30"
              onClick={() => onOpen(share)}
            >
              <td className="p-3">
                <div className="flex items-center gap-3">
                  <ItemMark share={share} />
                  <div>
                    <div className="font-medium text-ink">{share.itemName}</div>
                    <div className="text-xs text-ink-muted">
                      {resourceTypeLabel(share.resourceType)}
                    </div>
                  </div>
                </div>
              </td>
              <td className="p-3 text-ink-muted">
                {share.senderName || share.senderEmail || "Someone"}
              </td>
              <td className="p-3">
                <AccessPill label={accessLabel(share.permissionLabel)} />
              </td>
              <td className="p-3">
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-xs",
                    status === "Active" && "bg-success/15 text-success",
                    status === "Expired" && "bg-warning/15 text-warning",
                    status === "Revoked" && "bg-muted text-ink-muted",
                  )}
                >
                  {status}
                </span>
              </td>
              <td className="p-3 text-ink-muted">{formatExpiry(share.expiresAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RequestsList({
  items,
  accepted,
  busy,
  onAccept,
  onDecline,
}: {
  items: ShareSummary[];
  accepted: ShareSummary[];
  busy: boolean;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
}) {
  if (items.length === 0 && accepted.length === 0) {
    return <EmptyState title="No requests" body="Incoming share invites will show up here." />;
  }
  return (
    <div className="divide-y divide-hairline">
      {items.map((share) => (
        <div key={share.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <ItemMark share={share} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                {share.senderName || share.senderEmail || "Someone"} shared a{" "}
                {resourceTypeLabel(share.resourceType).toLowerCase()} with you
              </p>
              <p className="truncate text-xs text-ink-muted">
                {share.itemName} · {resourceTypeLabel(share.resourceType)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-faint">{relativeTime(share.createdAt)}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAccept(share.id)}
              className="h-9 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground disabled:opacity-50"
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecline(share.id)}
              className="h-9 rounded-lg hairline px-3 text-sm disabled:opacity-50"
            >
              Decline
            </button>
          </div>
        </div>
      ))}
      {accepted.slice(0, 8).map((share) => (
        <div key={`accepted-${share.id}`} className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <ItemMark share={share} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                {share.senderName || share.senderEmail || "Someone"} shared a{" "}
                {resourceTypeLabel(share.resourceType).toLowerCase()} with you
              </p>
              <p className="truncate text-xs text-ink-muted">
                {share.itemName} · {resourceTypeLabel(share.resourceType)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-ink-faint">{relativeTime(share.createdAt)}</span>
            <span className="rounded-md bg-success/15 px-2 py-0.5 font-medium text-success">
              Accepted
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function ItemMark({ share }: { share: ShareSummary }) {
  return (
    <span className="grid size-9 place-items-center rounded-lg bg-brand-softer text-brand">
      {share.resourceType === "document" ? (
        <FileText className="size-4" />
      ) : (
        <KeyRound className="size-4" />
      )}
    </span>
  );
}

function PeopleMark({ share }: { share: ShareSummary }) {
  const label = share.recipients[0] ? recipientLabel(share.recipients[0]) : peopleLine(share);
  if (share.recipientCount > 1) {
    return (
      <span className="grid size-7 place-items-center rounded-full bg-brand-soft text-brand">
        <Users className="size-3.5" />
      </span>
    );
  }
  return (
    <span className="grid size-7 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand">
      {initials(label)}
    </span>
  );
}

function AccessPill({ label }: { label: string }) {
  const edit = label.toLowerCase().includes("edit");
  return (
    <span
      className={cn(
        "rounded-md px-2 py-0.5 text-xs font-medium",
        edit ? "bg-success/15 text-success" : "bg-brand-softer text-brand",
      )}
    >
      {label}
    </span>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="px-6 py-16 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-muted">{body}</p>
    </div>
  );
}
