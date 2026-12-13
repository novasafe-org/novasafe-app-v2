import type { VaultItem } from "@/lib/vault-types";
import type { VaultWorkspaceModuleProps } from "@/components/workspace/modules/VaultWorkspaceModule";
import { VaultWorkspaceModule } from "@/components/workspace/modules/VaultWorkspaceModule";
import { DocumentsWorkspaceModule } from "@/components/workspace/modules/DocumentsWorkspaceModule";
import type { WorkspaceModuleDefinition } from "./types";

const VAULT_PATHS = new Set(["/vault", "/notes", "/favorites", "/archive"]);

export const workspaceModules: WorkspaceModuleDefinition[] = [
  {
    id: "vault",
    match: (pathname) => VAULT_PATHS.has(pathname),
    resolveOptions: (pathname): VaultWorkspaceModuleProps | undefined => {
      if (pathname === "/notes") {
        return { filter: (i: VaultItem) => !i.archived && i.type === "note" };
      }
      if (pathname === "/favorites") {
        return { filter: (i: VaultItem) => !i.archived && !!i.favorite };
      }
      if (pathname === "/archive") {
        return { filter: (i: VaultItem) => !!i.archived };
      }
      return {};
    },
    Component: VaultWorkspaceModule,
  },
  {
    id: "documents",
    match: (pathname) => pathname === "/documents" || pathname.startsWith("/documents/"),
    Component: DocumentsWorkspaceModule,
  },
];

export function resolveWorkspaceModule(pathname: string) {
  return workspaceModules.find((mod) => mod.match(pathname));
}