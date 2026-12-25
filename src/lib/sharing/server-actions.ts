import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { ApiError, shareApi } from "@/lib/api";
import { readSessionToken } from "@/lib/auth/session.server";
import { shareErrorMessage } from "./errors";
import { normalizeEmail } from "./format";
import {
  parseResolvedRecipient,
  parseShareDetail,
  parseShareList,
  parseShareSummary,
} from "./parse";
import {
  SHARE_EXPIRY_PRESETS_DAYS,
  type CreateShareResult,
  type ResolvedRecipient,
  type ShareDetail,
  type ShareResourceType,
  type ShareSummary,
} from "./types";

function requireToken(): string {
  const token = readSessionToken();
  if (!token) {
    throw new ApiError("Authentication required", 401, "UNAUTHENTICATED");
  }
  return token;
}

function rethrowSafe(err: unknown, fallback: string): never {
  if (err instanceof ApiError) {
    throw new ApiError(shareErrorMessage(err, fallback), err.status, err.code, null);
  }
  throw new ApiError(shareErrorMessage(err, fallback), 502, "SHARE_REQUEST_FAILED", null);
}

const resourceTypeSchema = z.enum(["vault_item", "card", "document"]);
const expirySchema = z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(15)]);
const permissionSchema = z.enum(["viewer", "editor"]);

export const listSentSharesAction = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ shares: ShareSummary[] }> => {
    try {
      const token = requireToken();
      const response = await shareApi.list(token, "sent");
      return { shares: parseShareList(response.shares) };
    } catch (err) {
      rethrowSafe(err, "Could not load items you shared.");
    }
  },
);

export const listReceivedSharesAction = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ shares: ShareSummary[] }> => {
    try {
      const token = requireToken();
      const response = await shareApi.list(token, "received");
      return { shares: parseShareList(response.shares) };
    } catch (err) {
      rethrowSafe(err, "Could not load items shared with you.");
    }
  },
);

export const resolveShareRecipientsAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ emails: z.array(z.string().min(1)).min(1).max(5) }).parse(input),
  )
  .handler(async ({ data }): Promise<{ recipients: ResolvedRecipient[] }> => {
    try {
      const token = requireToken();
      const emails = Array.from(new Set(data.emails.map(normalizeEmail)));
      const response = await shareApi.resolveRecipients(token, emails);
      const recipients = Array.isArray(response.recipients)
        ? response.recipients
            .map(parseResolvedRecipient)
            .filter((item): item is ResolvedRecipient => Boolean(item))
        : [];
      return { recipients };
    } catch (err) {
      rethrowSafe(err, "Could not look up that recipient.");
    }
  });

const createShareSchema = z.object({
  resources: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().optional(),
        resourceType: resourceTypeSchema,
      }),
    )
    .min(1)
    .max(50),
  recipientEmails: z.array(z.string().min(3)).min(1).max(5),
  permission: permissionSchema,
  expiresInDays: expirySchema,
});

export const createSharesAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => createShareSchema.parse(input))
  .handler(async ({ data }): Promise<CreateShareResult> => {
    const token = requireToken();
    if (!(SHARE_EXPIRY_PRESETS_DAYS as readonly number[]).includes(data.expiresInDays)) {
      throw new ApiError("Choose a supported expiry.", 400, "INVALID_EXPIRY");
    }

    const grouped = new Map<ShareResourceType, string[]>();
    for (const resource of data.resources) {
      const list = grouped.get(resource.resourceType) ?? [];
      if (!list.includes(resource.id)) list.push(resource.id);
      grouped.set(resource.resourceType, list);
    }

    const shares: ShareSummary[] = [];
    const failures: CreateShareResult["failures"] = [];

    for (const [resourceType, resourceIds] of grouped) {
      try {
        const response = await shareApi.create(token, {
          resourceIds,
          recipientEmails: data.recipientEmails.map(normalizeEmail),
          permission: data.permission,
          expiresInDays: data.expiresInDays,
          resourceType,
        });
        const created = Array.isArray(response.shares)
          ? response.shares
              .map(parseShareSummary)
              .filter((item): item is ShareSummary => Boolean(item))
          : [];
        shares.push(...created);
      } catch (err) {
        failures.push({
          resourceType,
          message: shareErrorMessage(err, "Could not share these items."),
          code: err instanceof ApiError ? err.code : undefined,
        });
      }
    }

    if (shares.length === 0) {
      const first = failures[0];
      throw new ApiError(
        first?.message || "Could not share these items.",
        400,
        first?.code || "SHARE_CREATE_FAILED",
      );
    }

    return { shares, failures };
  });

export const getShareDetailAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        shareId: z.string().min(1),
        shareIds: z.array(z.string().min(1)).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ share: ShareDetail }> => {
    try {
      const token = requireToken();
      const ids = Array.from(new Set([data.shareId, ...(data.shareIds ?? [])]));
      const details: ShareDetail[] = [];
      for (const id of ids) {
        const response = await shareApi.get(token, id);
        const parsed = parseShareDetail(response.share);
        if (parsed) details.push(parsed);
      }
      const primary = details[0];
      if (!primary) {
        throw new ApiError("This share is no longer available.", 404, "SHARE_NOT_FOUND");
      }
      if (details.length === 1) return { share: primary };

      const recipients = [];
      const seen = new Set<string>();
      for (const detail of details) {
        for (const recipient of detail.recipients) {
          const key = recipient.id || recipient.email.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          recipients.push(recipient);
        }
      }
      return {
        share: {
          ...primary,
          shareIds: details.map((item) => item.id),
          recipients,
          recipientCount: recipients.length,
        },
      };
    } catch (err) {
      rethrowSafe(err, "Could not load this share.");
    }
  });

export const revokeShareRecipientAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        shareId: z.string().min(1),
        shareIds: z.array(z.string().min(1)).optional(),
        recipientId: z.string().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ share: ShareDetail }> => {
    try {
      const token = requireToken();
      const ids = Array.from(new Set([data.shareId, ...(data.shareIds ?? [])]));
      let latest: ShareDetail | null = null;
      let lastError: unknown;
      for (const id of ids) {
        try {
          const response = await shareApi.revokeRecipient(token, id, data.recipientId);
          latest = parseShareDetail(response.share) ?? latest;
        } catch (err) {
          lastError = err;
        }
      }
      if (!latest) {
        rethrowSafe(lastError, "Could not revoke access.");
      }
      return { share: latest };
    } catch (err) {
      rethrowSafe(err, "Could not revoke access.");
    }
  });

export const revokeShareAllAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        shareId: z.string().min(1),
        shareIds: z.array(z.string().min(1)).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ share: ShareDetail | null }> => {
    try {
      const token = requireToken();
      const ids = Array.from(new Set([data.shareId, ...(data.shareIds ?? [])]));
      let latest: ShareDetail | null = null;
      let lastError: unknown;
      for (const id of ids) {
        try {
          const response = await shareApi.revokeAll(token, id);
          latest = parseShareDetail(response.share) ?? latest;
        } catch (err) {
          lastError = err;
        }
      }
      if (!latest && lastError) {
        rethrowSafe(lastError, "Could not revoke this share.");
      }
      return { share: latest };
    } catch (err) {
      rethrowSafe(err, "Could not revoke this share.");
    }
  });

export const acceptShareAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ shareId: z.string().min(1) }).parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    try {
      const token = requireToken();
      await shareApi.accept(token, data.shareId);
      return { ok: true };
    } catch (err) {
      rethrowSafe(err, "Could not accept this share.");
    }
  });

export const declineShareAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ shareId: z.string().min(1) }).parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    try {
      const token = requireToken();
      await shareApi.decline(token, data.shareId);
      return { ok: true };
    } catch (err) {
      rethrowSafe(err, "Could not decline this share.");
    }
  });

export const touchShareAction = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ shareId: z.string().min(1) }).parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    try {
      const token = requireToken();
      await shareApi.touch(token, data.shareId);
      return { ok: true };
    } catch (err) {
      rethrowSafe(err, "Could not open this share.");
    }
  });
