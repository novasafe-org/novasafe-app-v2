import { useEffect, useState } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  getVaultEditGuard,
  setVaultEditGuard,
  subscribeVaultEditGuard,
  vaultEditBlocksNavigation,
} from "@/lib/vault/edit-guard";

export function VaultUnsavedGuard() {
  const [open, setOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeVaultEditGuard(() => {
        if (!vaultEditBlocksNavigation()) setOpen(false);
      }),
    [],
  );

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!vaultEditBlocksNavigation()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!vaultEditBlocksNavigation()) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingHref(anchor.href);
      setOpen(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <ConfirmDialog
      open={open}
      title="Unsaved changes"
      description="You have unsaved edits on this vault item. Keep editing, or discard the changes and leave."
      cancelLabel="Keep editing"
      confirmLabel="Discard"
      destructive
      onOpenChange={(next) => {
        if (!next) {
          setOpen(false);
          setPendingHref(null);
        }
      }}
      onConfirm={() => {
        setVaultEditGuard({ dirty: false });
        setOpen(false);
        if (pendingHref) window.location.assign(pendingHref);
        setPendingHref(null);
      }}
    />
  );
}

export function vaultGuardIsDirty(): boolean {
  return getVaultEditGuard().dirty;
}
