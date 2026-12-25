export const vaultItemDetailQueryKey = (itemId: string) => ["vault", "item", itemId] as const;
export const vaultAttachmentsQueryKey = (itemId: string) =>
  ["vault", "attachments", itemId] as const;
