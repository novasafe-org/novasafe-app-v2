import { createFileRoute } from "@tanstack/react-router";

import { ApiError, documentsApi } from "@/lib/api";
import { readSessionToken } from "@/lib/auth/session.server";
import { isSafeNasGrantUrl } from "@/lib/documents/nas-grant";
import { sanitizePreviewError } from "@/lib/documents/preview-core";

function jsonError(status: number, message: string, code?: string) {
  return Response.json({ success: false, message, code }, { status });
}

export const Route = createFileRoute("/api/documents/$id/nas-grant")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const token = readSessionToken();
          if (!token) {
            return jsonError(401, "Authentication required", "UNAUTHENTICATED");
          }
          const grant = await documentsApi.getNasGrant(token, params.id);
          const url = grant.data?.url?.trim() ?? "";
          if (!isSafeNasGrantUrl(url)) {
            return jsonError(502, "Could not authorize document download.", "NAS_GRANT_INVALID");
          }
          return Response.json(
            {
              success: true,
              data: {
                url,
                expiresAt: grant.data.expiresAt,
              },
            },
            {
              headers: {
                "Cache-Control": "private, no-store",
              },
            },
          );
        } catch (err) {
          if (err instanceof ApiError) {
            return jsonError(
              err.status || 500,
              sanitizePreviewError(err, "Could not authorize document download."),
              err.code,
            );
          }
          return jsonError(
            500,
            sanitizePreviewError(err, "Could not authorize document download."),
          );
        }
      },
    },
  },
});
