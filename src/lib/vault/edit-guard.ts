type GuardState = {
  dirty: boolean;
  saving: boolean;
};

let state: GuardState = { dirty: false, saving: false };
const listeners = new Set<() => void>();

export function setVaultEditGuard(next: Partial<GuardState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function getVaultEditGuard(): GuardState {
  return state;
}

export function subscribeVaultEditGuard(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function vaultEditBlocksNavigation(): boolean {
  return state.dirty && !state.saving;
}
