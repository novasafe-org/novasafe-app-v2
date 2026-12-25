import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, KeyRound, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { listVaultItemsAction } from "@/lib/vault/server-actions";
import { listDocumentsWorkspaceAction } from "@/lib/documents/server-actions";
import { DOCUMENTS_QUERY_KEY } from "@/lib/documents/query-keys";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useDocumentsUi } from "@/lib/documents-ui-store";
import { useVault } from "@/lib/vault-store";
import { cn } from "@/lib/utils";

const VAULT_ITEMS_QUERY_KEY = ["vault", "items"] as const;
const RESULT_LIMIT = 6;

export function GlobalSearch({ query, onQuery }: { query: string; onQuery: (v: string) => void }) {
  const navigate = useNavigate();
  const documentsEnabled = useFeatureFlag("documents");
  const setSelected = useVault((s) => s.setSelected);
  const setPreviewId = useDocumentsUi((s) => s.setPreviewId);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const showResults = open && q.length > 0;

  const itemsQuery = useQuery({
    queryKey: VAULT_ITEMS_QUERY_KEY,
    queryFn: () => listVaultItemsAction({ data: {} }),
    staleTime: 60_000,
    enabled: showResults,
  });
  const docsQuery = useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => listDocumentsWorkspaceAction(),
    staleTime: 30_000,
    enabled: showResults && documentsEnabled,
  });

  const vaultHits = useMemo(() => {
    const items = itemsQuery.data?.items ?? [];
    return items
      .filter((item) => !item.archived)
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.username?.toLowerCase().includes(q) ||
          item.domain?.toLowerCase().includes(q) ||
          item.tags.some((tag) => tag.toLowerCase().includes(q)),
      )
      .slice(0, RESULT_LIMIT);
  }, [itemsQuery.data, q]);

  const documentHits = useMemo(() => {
    if (!documentsEnabled) return [];
    const documents = docsQuery.data?.documents ?? [];
    const folders = docsQuery.data?.folders ?? [];
    const folderNameById = new Map(folders.map((folder) => [folder.id, folder.name]));
    return documents
      .filter((doc) => {
        const folderName = doc.folderId ? (folderNameById.get(doc.folderId) ?? "") : "";
        return (
          doc.title.toLowerCase().includes(q) ||
          (doc.mimeType || "").toLowerCase().includes(q) ||
          folderName.toLowerCase().includes(q)
        );
      })
      .slice(0, RESULT_LIMIT);
  }, [docsQuery.data, documentsEnabled, q]);

  useEffect(() => {
    if (!showResults) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [showResults]);

  const close = () => {
    setOpen(false);
    onQuery("");
  };

  const loading =
    (itemsQuery.isFetching && !itemsQuery.data) ||
    (documentsEnabled && docsQuery.isFetching && !docsQuery.data);
  const empty = !loading && vaultHits.length === 0 && documentHits.length === 0;

  return (
    <div ref={rootRef} className="relative min-w-0 w-full">
      <label className="group flex h-9 w-full items-center gap-2 rounded-lg border border-hairline bg-[color:var(--canvas)] px-3 transition-colors focus-within:border-brand/30 focus-within:bg-surface">
        <Search className="size-3.5 shrink-0 text-ink-faint" strokeWidth={1.75} aria-hidden />
        <input
          value={query}
          onChange={(e) => {
            onQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search anything…"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
          aria-label="Search vault"
          aria-expanded={showResults}
          aria-controls="global-search-results"
        />
        <kbd className="hidden h-5 items-center rounded border border-hairline bg-surface px-1.5 text-[10px] text-ink-faint lg:inline-flex">
          Ctrl K
        </kbd>
      </label>

      {showResults ? (
        <div
          id="global-search-results"
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[min(70vh,28rem)] overflow-y-auto rounded-xl border border-hairline bg-surface py-1.5 shadow-[var(--shadow-float)]"
        >
          {loading ? (
            <p className="px-3 py-3 text-xs text-ink-muted">Searching…</p>
          ) : empty ? (
            <p className="px-3 py-3 text-xs text-ink-muted">
              No matching vault items or documents.
            </p>
          ) : (
            <>
              {vaultHits.length > 0 ? (
                <ResultGroup title="Vault items">
                  {vaultHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/70"
                      onClick={() => {
                        setSelected(item.id);
                        close();
                        void navigate({ to: "/vault" });
                      }}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                        <KeyRound className="size-3.5" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">
                          {item.title}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          Vault item
                          {item.username || item.domain ? ` · ${item.username || item.domain}` : ""}
                        </span>
                      </span>
                    </button>
                  ))}
                </ResultGroup>
              ) : null}
              {documentHits.length > 0 ? (
                <ResultGroup title="Documents">
                  {documentHits.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      role="option"
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/70"
                      onClick={() => {
                        setPreviewId(doc.id);
                        close();
                        void navigate({ to: "/documents" });
                      }}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                        <FileText className="size-3.5" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">
                          {doc.title}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          Document{doc.mimeType ? ` · ${doc.mimeType}` : ""}
                        </span>
                      </span>
                    </button>
                  ))}
                </ResultGroup>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function ResultGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1">
      <div
        className={cn("px-3 pb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-faint")}
      >
        {title}
      </div>
      {children}
    </div>
  );
}
