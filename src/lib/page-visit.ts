const PREFIX = "ns_page_visited:";

export function pageVisitKey(pageId: string): string {
  return `${PREFIX}${pageId}`;
}

export function hasVisitedPage(pageId: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(pageVisitKey(pageId)) === "1";
  } catch {
    return false;
  }
}

export function markPageVisited(pageId: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(pageVisitKey(pageId), "1");
  } catch {
    /* private mode / quota */
  }
}

export function clearPageVisits(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
