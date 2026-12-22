import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { bindRequestIdentity } from "../../../lib/request-context";
import {
  OrganizationService,
  SlugConflictError,
} from "../../../lib/modules/organization/organization.service";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const { name, industry, teamSize } = body;

  if (!name || typeof name !== "string" || name.trim().length === 0) {
    return jsonResponse({ error: "Organization name is required", code: "VALIDATION_ERROR" }, 400);
  }

  const slug = toSlug(name as string);
  if (!slug) {
    return jsonResponse(
      { error: "Name must contain at least one alphanumeric character", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const db = getMongoDb();

  const actorId = new ObjectId(session.user.id);

  const existingMembership = await db
    .collection("memberships")
    .findOne({ userId: actorId });

  if (existingMembership) {
    return jsonResponse(
      { error: "You already belong to an organization", code: "ALREADY_HAS_ORG" },
      409,
    );
  }

  const settings: Record<string, unknown> = {};
  if (typeof industry === "string" && industry.trim()) {
    settings.industry = industry.trim();
  }
  if (typeof teamSize === "string" && teamSize.trim()) {
    settings.size = teamSize.trim();
  }

  try {
    const service = new OrganizationService(db);
    const org = await service.createOrganization(
      {
        name: name.trim(),
        slug,
        plan: "free",
        ownerEmail: session.user.email,
        settings: Object.keys(settings).length > 0 ? settings : undefined,
      },
      { headers: request.headers, actorId },
    );

    bindRequestIdentity({ orgId: org._id.toString() });
    return jsonResponse(org, 201);
  } catch (err) {
    if (err instanceof SlugConflictError) {
      return jsonResponse({ error: err.message, code: "SLUG_CONFLICT" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
