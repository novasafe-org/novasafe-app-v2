import { create } from "zustand";
import { persist } from "zustand/middleware";

import { SIDEBAR_ICON_STRIP_WIDTH } from "@/lib/sidebar-layout";
import type { ShareResourceRef } from "@/lib/sharing/types";

export type NewItemTypeHint = "password" | "card" | "note" | null;

export type PrimarySidebarMode = "expanded" | "icons";

interface UIState {
  query: string;
  setQuery: (v: string) => void;
  newOpen: boolean;
  setNewOpen: (v: boolean) => void;
  newItemType: NewItemTypeHint;
  setNewItemType: (v: NewItemTypeHint) => void;
  shareOpen: boolean;
  shareTargets: ShareResourceRef[];
  shareEditId: string | null;
  shareEditIds: string[];
  openShare: (target?: string | ShareResourceRef | ShareResourceRef[]) => void;
  openShareEdit: (input: {
    shareId: string;
    shareIds?: string[];
    resource: ShareResourceRef;
  }) => void;
  closeShare: () => void;

  primarySidebarMode: PrimarySidebarMode;
  setPrimarySidebarMode: (mode: PrimarySidebarMode) => void;
  togglePrimarySidebar: () => void;

  vaultPanelOpen: boolean;
  setVaultPanelOpen: (open: boolean) => void;
  toggleVaultPanel: () => void;
  vaultPanelWidth: number;
  setVaultPanelWidth: (width: number) => void;
}

/** Secondary workspace sidebar collapsed width (same as primary icon strip). */
export const VAULT_PANEL_COLLAPSED_WIDTH = SIDEBAR_ICON_STRIP_WIDTH;

const VAULT_PANEL_MIN = 232;
const VAULT_PANEL_MAX = 480;
const VAULT_PANEL_DEFAULT = 288;

export const clampVaultPanelWidth = (width: number) =>
  Math.min(VAULT_PANEL_MAX, Math.max(VAULT_PANEL_MIN, Math.round(width)));

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      query: "",
      setQuery: (v) => set({ query: v }),
      newOpen: false,
      setNewOpen: (v) => set({ newOpen: v }),
      newItemType: null,
      setNewItemType: (v) => set({ newItemType: v }),
      shareOpen: false,
      shareTargets: [],
      shareEditId: null,
      shareEditIds: [],
      openShare: (target) =>
        set({
          shareOpen: true,
          shareEditId: null,
          shareEditIds: [],
          shareTargets: !target
            ? []
            : typeof target === "string"
              ? [{ id: "", title: target, resourceType: "vault_item" }]
              : Array.isArray(target)
                ? target
                : [target],
        }),
      openShareEdit: ({ shareId, shareIds, resource }) =>
        set({
          shareOpen: true,
          shareEditId: shareId,
          shareEditIds: shareIds?.length ? shareIds : [shareId],
          shareTargets: [resource],
        }),
      closeShare: () =>
        set({ shareOpen: false, shareTargets: [], shareEditId: null, shareEditIds: [] }),

      primarySidebarMode: "icons",
      setPrimarySidebarMode: (mode) => set({ primarySidebarMode: mode }),
      togglePrimarySidebar: () => {
        const mode = get().primarySidebarMode;
        set({ primarySidebarMode: mode === "expanded" ? "icons" : "expanded" });
      },

      vaultPanelOpen: true,
      setVaultPanelOpen: (open) => set({ vaultPanelOpen: open }),
      toggleVaultPanel: () => set((s) => ({ vaultPanelOpen: !s.vaultPanelOpen })),
      vaultPanelWidth: VAULT_PANEL_DEFAULT,
      setVaultPanelWidth: (width) => set({ vaultPanelWidth: clampVaultPanelWidth(width) }),
    }),
    {
      name: "novasafe-ui-v1",
      partialize: (s) => ({
        vaultPanelOpen: s.vaultPanelOpen,
        vaultPanelWidth: s.vaultPanelWidth,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) state.primarySidebarMode = "icons";
      },
    },
  ),
);
