import { create } from "zustand";

export type DocViewMode = "list" | "grid";
export type DocTypeFilter = "all" | "pdf" | "images" | "documents" | "sheets" | "other";
export type DocSort =
  | "modified"
  | "added"
  | "name-asc"
  | "name-desc"
  | "size";

interface DocumentsUiState {
  /** null = All Documents */
  folderId: string | null;
  selectedIds: string[];
  previewId: string | null;
  viewMode: DocViewMode;
  typeFilter: DocTypeFilter;
  sort: DocSort;
  search: string;
  foldersExpanded: boolean;
  uploadOpen: boolean;
  setFolderId: (folderId: string | null) => void;
  setSelectedIds: (ids: string[]) => void;
  toggleSelected: (id: string) => void;
  clearSelection: () => void;
  setPreviewId: (id: string | null) => void;
  setViewMode: (mode: DocViewMode) => void;
  setTypeFilter: (filter: DocTypeFilter) => void;
  setSort: (sort: DocSort) => void;
  setSearch: (search: string) => void;
  setFoldersExpanded: (expanded: boolean) => void;
  setUploadOpen: (open: boolean) => void;
}

export const useDocumentsUi = create<DocumentsUiState>((set, get) => ({
  folderId: null,
  selectedIds: [],
  previewId: null,
  viewMode: "list",
  typeFilter: "all",
  sort: "modified",
  search: "",
  foldersExpanded: false,
  uploadOpen: false,
  setFolderId: (folderId) => set({ folderId, selectedIds: [], previewId: null }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
  toggleSelected: (id) => {
    const cur = get().selectedIds;
    set({
      selectedIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    });
  },
  clearSelection: () => set({ selectedIds: [] }),
  setPreviewId: (previewId) => set({ previewId }),
  setViewMode: (viewMode) => set({ viewMode }),
  setTypeFilter: (typeFilter) => set({ typeFilter }),
  setSort: (sort) => set({ sort }),
  setSearch: (search) => set({ search }),
  setFoldersExpanded: (foldersExpanded) => set({ foldersExpanded }),
  setUploadOpen: (uploadOpen) => set({ uploadOpen }),
}));
