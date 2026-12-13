import { apiFetch } from "../http";

const PREFIX = "/api/v1/folders";

export interface VaultFolderRecord {
  id: string;
  name: string;
  color?: string | null;
  itemCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface VaultFoldersEnvelope {
  success: boolean;
  source?: string;
  data: VaultFolderRecord[];
}

export interface VaultFolderEnvelope {
  success: boolean;
  source?: string;
  data: VaultFolderRecord;
}

export const foldersApi = {
  list(token: string) {
    return apiFetch<VaultFoldersEnvelope>(PREFIX, {
      method: "GET",
      token,
    });
  },

  get(token: string, id: string) {
    return apiFetch<VaultFolderEnvelope>(`${PREFIX}/${id}`, {
      method: "GET",
      token,
    });
  },

  create(token: string, payload: { name: string; color?: string | null }) {
    return apiFetch<VaultFolderEnvelope>(PREFIX, {
      method: "POST",
      token,
      body: payload,
    });
  },
};

export type FoldersApi = typeof foldersApi;