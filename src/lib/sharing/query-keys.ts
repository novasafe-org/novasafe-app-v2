export const SHARES_SENT_QUERY_KEY = ["shares", "sent"] as const;
export const SHARES_RECEIVED_QUERY_KEY = ["shares", "received"] as const;
export const shareDetailQueryKey = (shareId: string) => ["shares", "detail", shareId] as const;
