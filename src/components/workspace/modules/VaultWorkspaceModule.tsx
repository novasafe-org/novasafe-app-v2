import { VaultPage, type VaultPageProps } from "@/components/vault/VaultPage";

export type VaultWorkspaceModuleProps = VaultPageProps;

/** Vault credentials workspace (sidebar list + item inspector). */
export function VaultWorkspaceModule(props: VaultWorkspaceModuleProps) {
  return <VaultPage {...props} />;
}