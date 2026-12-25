import { createFileRoute } from "@tanstack/react-router";

import { ApiError } from "@/lib/api";
import { loadAuthorizedDocumentBytes } from "@/lib/documents/download.server";
import { sanitizePreviewError } from "@/lib/documents/preview-core";

function jsonError(status: number, message: string, code?: string) {
  return Response.json({ success: false, message, code }, { status });
}

function safeFilename(name: string): string {
  return name.replace(/[\r\n"]/g, "").slice(0, 180) || "document";
}

export const Route = createFileRoute("/api/documents/$id/content")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const file = await loadAuthorizedDocumentBytes(params.id);
          return new Response(file.bytes, {
            status: 200,
            headers: {
              "Content-Type": file.contentType || "application/octet-stream",
              "Content-Length": String(file.sizeBytes),
              "Content-Disposition": `inline; filename="${safeFilename(file.filename)}"`,
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch (err) {
          if (err instanceof ApiError) {
            return jsonError(
              err.status || 500,
              sanitizePreviewError(err, "Could not download this document."),
              err.code,
            );
          }
          return jsonError(500, sanitizePreviewError(err, "Could not download this document."));
        }
      },
    },
  },
});
