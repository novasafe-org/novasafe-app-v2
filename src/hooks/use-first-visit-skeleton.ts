import { useEffect, useState } from "react";

import { hasVisitedPage, markPageVisited } from "@/lib/page-visit";

const MIN_SKELETON_MS = 180;

/**
 * First visit this session: always show the skeleton, even if prefetch already
 * filled the cache. Later visits skip the skeleton when data is ready.
 */
export function useFirstVisitSkeleton(pageId: string, dataReady: boolean): boolean {
  const [show, setShow] = useState(() => !hasVisitedPage(pageId));

  useEffect(() => {
    if (hasVisitedPage(pageId)) {
      setShow(false);
      return;
    }
    if (!dataReady) {
      setShow(true);
      return;
    }
    const started = Date.now();
    const timer = window.setTimeout(
      () => {
        markPageVisited(pageId);
        setShow(false);
      },
      Math.max(0, MIN_SKELETON_MS - (Date.now() - started)),
    );
    return () => window.clearTimeout(timer);
  }, [pageId, dataReady]);

  return show;
}
